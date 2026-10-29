"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import JsBarcode from "jsbarcode";
import {
  getInventoryLabel,
  getInventoryUnits,
  getStockMovements,
  getWarehouseProducts,
  getWarehouses,
  receiveInventory,
  scanInventoryUnit,
  transferInventoryUnits,
  updateInventoryUnitStatus,
  WAREHOUSE_PAGE_SIZE,
  type InventoryUnit,
  type StockMovement,
  type Warehouse,
  type WarehouseProduct,
} from "@/lib/warehouseApi";
import {
  isValidWarehouseBarcode,
  normalizeWarehouseBarcode,
} from "@/lib/warehouseBarcode";

const fieldClassName =
  "w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-900";

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });

export default function WarehousePage() {
  const t = useTranslations("Warehouse");
  const locale = useLocale();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<WarehouseProduct[]>([]);
  const [units, setUnits] = useState<InventoryUnit[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [movementPage, setMovementPage] = useState(1);
  const [movementTotal, setMovementTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [removingUnitId, setRemovingUnitId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [receiveNote, setReceiveNote] = useState("");
  const [receivedBarcodes, setReceivedBarcodes] = useState<string[]>([]);

  const [scanBarcode, setScanBarcode] = useState("");
  const [scannedUnit, setScannedUnit] = useState<InventoryUnit | null>(null);
  const [transferBarcodes, setTransferBarcodes] = useState("");
  const [destinationWarehouseId, setDestinationWarehouseId] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const refreshData = useCallback(async (
    requestedInventoryPage = inventoryPage,
    requestedMovementPage = movementPage,
  ) => {
    const [unitPage, movementPage] = await Promise.all([
      getInventoryUnits(requestedInventoryPage),
      getStockMovements(requestedMovementPage),
    ]);
    setUnits(unitPage.data);
    setInventoryPage(unitPage.page);
    setInventoryTotal(unitPage.total);
    setMovements(movementPage.data);
    setMovementPage(movementPage.page);
    setMovementTotal(movementPage.total);
  }, [inventoryPage, movementPage]);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      getWarehouses(),
      getWarehouseProducts(),
      getInventoryUnits(1),
      getStockMovements(1),
    ])
      .then(([warehouseData, productData, unitPage, movementPage]) => {
        if (cancelled) return;
        setWarehouses(warehouseData);
        setProducts(productData);
        setUnits(unitPage.data);
        setInventoryPage(unitPage.page);
        setInventoryTotal(unitPage.total);
        setMovements(movementPage.data);
        setMovementPage(movementPage.page);
        setMovementTotal(movementPage.total);
        setWarehouseId(
          warehouseData.find((warehouse) => warehouse.isPrimary)?.id ??
            warehouseData[0]?.id ?? "",
        );
        setDestinationWarehouseId(
          warehouseData.find((warehouse) => !warehouse.isPrimary)?.id ??
            warehouseData[0]?.id ?? "",
        );
        setProductId(productData[0]?.id ?? "");
      })
      .catch(() => {
        if (!cancelled) setError(t("loadError"));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [t]);

  const handleReceive = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const receivedQuantity = Number(quantity);
    if (
      !Number.isInteger(receivedQuantity) ||
      receivedQuantity < 1 ||
      receivedQuantity > 5000
    ) {
      setError(t("invalidQuantity"));
      return;
    }

    setIsSaving(true);
    setError(null);
    setNotice(null);
    setReceivedBarcodes([]);

    try {
      const result = await receiveInventory({
        productId,
        warehouseId,
        quantity: receivedQuantity,
        ...(receiveNote.trim() && { note: receiveNote.trim() }),
      });
      const barcodes = result.units.map((unit) =>
        normalizeWarehouseBarcode(unit.barcode),
      );
      if (
        result.received !== barcodes.length ||
        barcodes.some((barcode) => !isValidWarehouseBarcode(barcode))
      ) {
        setError(t("invalidGeneratedBarcode"));
        await refreshData(1, 1);
        return;
      }
      setReceivedBarcodes(barcodes);
      setNotice(t("received", { count: result.received }));
      setQuantity("1");
      setReceiveNote("");
      await refreshData(1, 1);
    } catch {
      setError(t("operationError"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleScan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const barcode = normalizeWarehouseBarcode(scanBarcode);
    if (!barcode) return;

    if (!isValidWarehouseBarcode(barcode)) {
      setError(t("invalidBarcode"));
      setScannedUnit(null);
      return;
    }

    setError(null);
    setNotice(null);
    setScannedUnit(null);
    try {
      const unit = await scanInventoryUnit(barcode);
      if (normalizeWarehouseBarcode(unit.barcode) !== barcode) {
        setError(t("scanError"));
        return;
      }
      setScanBarcode(barcode);
      setScannedUnit(unit);
    } catch {
      setError(t("scanError"));
    }
  };

  const handleTransfer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const barcodes = transferBarcodes
      .split(/[\s,;]+/)
      .map(normalizeWarehouseBarcode)
      .filter(Boolean);
    if (!barcodes.length) return;

    if (barcodes.length > 500) {
      setError(t("tooManyBarcodes"));
      return;
    }
    if (barcodes.some((barcode) => !isValidWarehouseBarcode(barcode))) {
      setError(t("invalidBarcode"));
      return;
    }
    if (new Set(barcodes).size !== barcodes.length) {
      setError(t("duplicateBarcodes"));
      return;
    }

    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await transferInventoryUnits({
        barcodes,
        destinationWarehouseId,
        ...(transferNote.trim() && { note: transferNote.trim() }),
      });
      setNotice(t("transferred", { count: result.transferred }));
      setTransferBarcodes("");
      setTransferNote("");
      await refreshData(1, 1);
    } catch {
      setError(t("operationError"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveBarcode = async (unit: InventoryUnit) => {
    if (unit.status !== "IN_STOCK") return;
    if (!window.confirm(t("removeBarcodeConfirm", { barcode: unit.barcode }))) {
      return;
    }

    setRemovingUnitId(unit.id);
    setError(null);
    setNotice(null);
    try {
      await updateInventoryUnitStatus(unit.id, {
        status: "WRITTEN_OFF",
        note: t("removeBarcodeNote"),
      });
      setNotice(t("barcodeRemoved"));
      await refreshData(inventoryPage, movementPage);
    } catch {
      setError(t("removeBarcodeError"));
    } finally {
      setRemovingUnitId(null);
    }
  };

  const handlePrintLabel = async (barcode: string) => {
    setError(null);
    const normalizedBarcode = normalizeWarehouseBarcode(barcode);
    if (!isValidWarehouseBarcode(normalizedBarcode)) {
      setError(t("invalidBarcode"));
      return;
    }

    const printWindow = window.open("", "_blank", "width=480,height=320");
    if (!printWindow) {
      setError(t("popupBlocked"));
      return;
    }

    try {
      const label = await getInventoryLabel(normalizedBarcode);
      const labelValue = normalizeWarehouseBarcode(label.value);
      if (
        label.format !== "CODE128" ||
        labelValue !== normalizedBarcode ||
        !isValidWarehouseBarcode(labelValue)
      ) {
        throw new Error("Invalid barcode label response");
      }

      const svg = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg",
      );
      let barcodeIsValid = false;
      JsBarcode(svg, labelValue, {
        format: label.format,
        width: 0.85,
        height: 38,
        displayValue: false,
        margin: 2,
        lineColor: "#111827",
        background: "#ffffff",
        valid: (valid) => {
          barcodeIsValid = valid;
        },
      });
      if (!barcodeIsValid || !svg.querySelector("rect")) {
        throw new Error("JsBarcode rejected the barcode value");
      }

      const barcodeSvg = new XMLSerializer().serializeToString(svg);
      printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(labelValue)}</title><style>@page{size:100mm 55mm;margin:2mm}*{box-sizing:border-box}html,body{margin:0;padding:0;font-family:Arial,sans-serif;color:#111827}.label{width:96mm;min-height:48mm;padding:3mm 4mm;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2mm}.name{max-width:88mm;font-size:11pt;font-weight:600;line-height:1.2;overflow-wrap:anywhere}.barcode{width:100%;max-height:32mm}.barcode svg{display:block;width:100%;height:auto;max-height:32mm}.value{font:8pt ui-monospace,monospace;letter-spacing:.2mm}.warehouse{font-size:8pt;color:#4b5563}@media screen{body{padding:12px;background:#f3f4f6}.label{margin:auto;background:white;border:1px solid #e5e7eb;border-radius:8px}}</style></head><body><div class="label"><div class="name">${escapeHtml(label.productName)}</div><div class="barcode">${barcodeSvg}</div><div class="value">${escapeHtml(labelValue)}</div><div class="warehouse">${escapeHtml(label.warehouseName)}</div></div><script>window.onload=()=>window.print()</script></body></html>`);
      printWindow.document.close();
    } catch {
      printWindow.close();
      setError(t("labelError"));
    }
  };

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(value));

  const statusLabel = (status: string) =>
    t(`statuses.${status}` as "statuses.IN_STOCK");

  const inStockCount = units.filter((unit) => unit.status === "IN_STOCK").length;
  const inventoryTotalPages = Math.max(
    1,
    Math.ceil(inventoryTotal / WAREHOUSE_PAGE_SIZE),
  );
  const movementTotalPages = Math.max(
    1,
    Math.ceil(movementTotal / WAREHOUSE_PAGE_SIZE),
  );
  const inventoryFrom = inventoryTotal === 0
    ? 0
    : (inventoryPage - 1) * WAREHOUSE_PAGE_SIZE + 1;
  const inventoryTo = (inventoryPage - 1) * WAREHOUSE_PAGE_SIZE + units.length;
  const movementFrom = movementTotal === 0
    ? 0
    : (movementPage - 1) * WAREHOUSE_PAGE_SIZE + 1;
  const movementTo = (movementPage - 1) * WAREHOUSE_PAGE_SIZE + movements.length;

  if (isLoading) {
    return <p className="text-sm text-gray-600">{t("loading")}</p>;
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-amber-700">
            {t("eyebrow")}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-gray-900">{t("title")}</h1>
          <p className="mt-2 text-sm text-gray-600">{t("description")}</p>
        </div>
        <button
          type="button"
          onClick={() => void refreshData().catch(() => setError(t("loadError")))}
          className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {t("refresh")}
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">{notice}</p>}

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">{t("unitsTotal")}</p>
          <p className="mt-2 text-3xl font-bold text-gray-900">{inventoryTotal}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">{t("availableOnPage")}</p>
          <p className="mt-2 text-3xl font-bold text-gray-900">{inStockCount}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">{t("warehouses")}</p>
          <p className="mt-2 text-3xl font-bold text-gray-900">{warehouses.length}</p>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <form onSubmit={handleReceive} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{t("receiveTitle")}</h2>
            <p className="mt-1 text-sm text-gray-500">{t("receiveDescription")}</p>
          </div>
          <label className="block space-y-1.5 text-sm font-medium text-gray-700">
            {t("product")}
            <select className={fieldClassName} value={productId} onChange={(event) => setProductId(event.target.value)} required>
              {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
            </select>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
              {t("warehouse")}
              <select className={fieldClassName} value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} required>
                {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
              {t("quantity")}
              <input className={fieldClassName} type="number" min="1" max="5000" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
            </label>
          </div>
          <label className="block space-y-1.5 text-sm font-medium text-gray-700">
            {t("noteOptional")}
            <input className={fieldClassName} value={receiveNote} onChange={(event) => setReceiveNote(event.target.value)} maxLength={500} />
          </label>
          <button disabled={isSaving || !products.length || !warehouses.length} className="rounded-xl bg-gray-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50">
            {isSaving ? t("saving") : t("receive")}
          </button>
          {receivedBarcodes.length > 0 && (
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-sm font-semibold text-gray-800">{t("createdBarcodes")}</p>
              <ul className="mt-2 max-h-36 space-y-2 overflow-y-auto">
                {receivedBarcodes.map((barcode) => (
                  <li key={barcode} className="flex items-center justify-between gap-3 text-sm">
                    <code className="break-all text-gray-700">{barcode}</code>
                    <button type="button" onClick={() => void handlePrintLabel(barcode)} className="shrink-0 font-medium text-amber-800 hover:underline">{t("print")}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>

        <div className="space-y-6">
          <form onSubmit={handleScan} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">{t("scanTitle")}</h2>
              <p className="mt-1 text-sm text-gray-500">{t("scanDescription")}</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input className={fieldClassName} value={scanBarcode} onChange={(event) => setScanBarcode(event.target.value)} placeholder="FS-…" aria-label={t("barcode")} />
              <button className="rounded-xl bg-gray-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800">{t("find")}</button>
            </div>
            {scannedUnit && (
              <div className="rounded-xl bg-gray-50 p-4 text-sm">
                <p className="font-semibold text-gray-900">{scannedUnit.product.name}</p>
                <p className="mt-1 text-gray-600">{scannedUnit.barcode}</p>
                <p className="mt-1 text-gray-600">{scannedUnit.warehouse.name} · {statusLabel(scannedUnit.status)}</p>
                <button type="button" onClick={() => void handlePrintLabel(scannedUnit.barcode)} className="mt-3 font-medium text-amber-800 hover:underline">{t("printLabel")}</button>
              </div>
            )}
          </form>

          <form onSubmit={handleTransfer} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">{t("transferTitle")}</h2>
              <p className="mt-1 text-sm text-gray-500">{t("transferDescription")}</p>
            </div>
            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
              {t("barcodes")}
              <textarea className={fieldClassName} rows={3} value={transferBarcodes} onChange={(event) => setTransferBarcodes(event.target.value)} placeholder="FS-…" required />
            </label>
            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
              {t("destination")}
              <select className={fieldClassName} value={destinationWarehouseId} onChange={(event) => setDestinationWarehouseId(event.target.value)} required>
                {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
              {t("noteOptional")}
              <input className={fieldClassName} value={transferNote} onChange={(event) => setTransferNote(event.target.value)} maxLength={500} />
            </label>
            <button disabled={isSaving || warehouses.length < 2} className="rounded-xl bg-gray-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50">
              {isSaving ? t("saving") : t("transfer")}
            </button>
          </form>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-2 border-b border-gray-200 p-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{t("inventoryTitle")}</h2>
            <p className="mt-1 text-sm text-gray-500">{t("paginationSummary", { from: inventoryFrom, to: inventoryTo, total: inventoryTotal })}</p>
          </div>
        </div>
        {units.length === 0 ? (
          <p className="p-6 text-sm text-gray-500">{t("emptyInventory")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-5 py-3">{t("product")}</th>
                  <th className="px-5 py-3">{t("barcode")}</th>
                  <th className="px-5 py-3">{t("warehouse")}</th>
                  <th className="px-5 py-3">{t("status")}</th>
                  <th className="px-5 py-3">{t("date")}</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {units.map((unit) => (
                  <tr key={unit.id} className="hover:bg-gray-50">
                    <td className="whitespace-nowrap px-5 py-3 font-medium text-gray-900">{unit.product.name}</td>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-gray-600">{unit.barcode}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-gray-600">{unit.warehouse.name}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-gray-600">{statusLabel(unit.status)}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-gray-500">{formatDate(unit.createdAt)}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <div className="flex justify-end gap-3">
                        <button type="button" onClick={() => void handlePrintLabel(unit.barcode)} className="font-medium text-amber-800 hover:underline">{t("print")}</button>
                        {unit.status === "IN_STOCK" && (
                          <button
                            type="button"
                            disabled={removingUnitId !== null}
                            onClick={() => void handleRemoveBarcode(unit)}
                            className="font-medium text-red-700 hover:underline disabled:opacity-50"
                          >
                            {removingUnitId === unit.id ? t("removingBarcode") : t("removeBarcode")}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {inventoryTotal > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-5 py-4">
            <button
              type="button"
              disabled={inventoryPage <= 1}
              onClick={() => void refreshData(inventoryPage - 1, movementPage).catch(() => setError(t("loadError")))}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40"
            >
              {t("previousPage")}
            </button>
            <span className="text-sm text-gray-500">{t("pageOf", { page: inventoryPage, totalPages: inventoryTotalPages })}</span>
            <button
              type="button"
              disabled={inventoryPage >= inventoryTotalPages}
              onClick={() => void refreshData(inventoryPage + 1, movementPage).catch(() => setError(t("loadError")))}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40"
            >
              {t("nextPage")}
            </button>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 p-5">
          <h2 className="text-lg font-semibold text-gray-900">{t("historyTitle")}</h2>
          <p className="mt-1 text-sm text-gray-500">{t("paginationSummary", { from: movementFrom, to: movementTo, total: movementTotal })}</p>
        </div>
        {movements.length === 0 ? (
          <p className="p-6 text-sm text-gray-500">{t("emptyHistory")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-5 py-3">{t("date")}</th>
                  <th className="px-5 py-3">{t("operation")}</th>
                  <th className="px-5 py-3">{t("product")}</th>
                  <th className="px-5 py-3">{t("barcode")}</th>
                  <th className="px-5 py-3">{t("route")}</th>
                  <th className="px-5 py-3">{t("employee")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td className="whitespace-nowrap px-5 py-3 text-gray-500">{formatDate(movement.createdAt)}</td>
                    <td className="whitespace-nowrap px-5 py-3 font-medium text-gray-800">{t(`operations.${movement.type}` as "operations.RECEIVED")}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-gray-700">{movement.productUnit.product.name}</td>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-gray-600">{movement.productUnit.barcode}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-gray-600">{movement.fromWarehouse?.name ?? "—"}{movement.fromWarehouse && movement.toWarehouse ? " → " : ""}{movement.toWarehouse?.name ?? ""}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-gray-600">{movement.actor?.displayName ?? movement.actor?.username ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {movementTotal > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-5 py-4">
            <button
              type="button"
              disabled={movementPage <= 1}
              onClick={() => void refreshData(inventoryPage, movementPage - 1).catch(() => setError(t("loadError")))}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40"
            >
              {t("previousPage")}
            </button>
            <span className="text-sm text-gray-500">{t("pageOf", { page: movementPage, totalPages: movementTotalPages })}</span>
            <button
              type="button"
              disabled={movementPage >= movementTotalPages}
              onClick={() => void refreshData(inventoryPage, movementPage + 1).catch(() => setError(t("loadError")))}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40"
            >
              {t("nextPage")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
