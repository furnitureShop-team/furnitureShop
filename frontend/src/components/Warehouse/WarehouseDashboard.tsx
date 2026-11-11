'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import JsBarcode from 'jsbarcode';
import { CustomSelect } from '@/components/CustomSelect';
import { Link } from '@/i18n/navigation';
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
  type MovementFilters,
  type StockMovement,
  type UnitFilters,
  type Warehouse,
  type WarehouseProduct,
} from '@/lib/warehouseApi';
import {
  isValidWarehouseBarcode,
  normalizeWarehouseBarcode,
} from '@/lib/warehouseBarcode';

export type WarehouseSection = 'receive' | 'units' | 'history';

const fieldClassName =
  'w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-900 focus:ring-2 focus:ring-amber-200';
const buttonClassName =
  'rounded-xl bg-gray-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });

interface WarehouseDashboardProps {
  section: WarehouseSection;
}

type Confirmation =
  | { kind: 'draft'; barcode: string }
  | { kind: 'trash'; barcode: string }
  | { kind: 'cancelDraft' }
  | { kind: 'unit'; unit: InventoryUnit }
  | null;

interface SavedReceivingDraft {
  pending: string[];
  discarded: string[];
  productId: string;
  warehouseId: string;
  quantity: string;
  receiveNote: string;
}

const readSavedDraft = (): SavedReceivingDraft => {
  const empty: SavedReceivingDraft = {
    pending: [],
    discarded: [],
    productId: '',
    warehouseId: '',
    quantity: '1',
    receiveNote: '',
  };
  if (typeof window === 'undefined') return empty;
  try {
    const rawDraft = sessionStorage.getItem('warehouse-receive-draft');
    if (!rawDraft) return empty;
    const draft = JSON.parse(rawDraft) as Partial<SavedReceivingDraft>;
    return {
      pending: Array.isArray(draft.pending)
        ? draft.pending.filter(
            (value): value is string =>
              typeof value === 'string' && isValidWarehouseBarcode(value),
          )
        : [],
      discarded: Array.isArray(draft.discarded)
        ? draft.discarded.filter(
            (value): value is string =>
              typeof value === 'string' && isValidWarehouseBarcode(value),
          )
        : [],
      productId: typeof draft.productId === 'string' ? draft.productId : '',
      warehouseId:
        typeof draft.warehouseId === 'string' ? draft.warehouseId : '',
      quantity: typeof draft.quantity === 'string' ? draft.quantity : '1',
      receiveNote:
        typeof draft.receiveNote === 'string' ? draft.receiveNote : '',
    };
  } catch {
    sessionStorage.removeItem('warehouse-receive-draft');
    return empty;
  }
};

export default function WarehouseDashboard({
  section,
}: WarehouseDashboardProps) {
  const t = useTranslations('Warehouse');
  const locale = useLocale();
  const [savedDraft] = useState(readSavedDraft);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<WarehouseProduct[]>([]);
  const [units, setUnits] = useState<InventoryUnit[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [movementPage, setMovementPage] = useState(1);
  const [movementTotal, setMovementTotal] = useState(0);
  const [unitFilters, setUnitFilters] = useState<UnitFilters>({});
  const [movementFilters, setMovementFilters] = useState<MovementFilters>({});
  const [unitSearch, setUnitSearch] = useState('');
  const [unitStatus, setUnitStatus] = useState('');
  const [unitDateFrom, setUnitDateFrom] = useState('');
  const [unitDateTo, setUnitDateTo] = useState('');
  const [movementSearch, setMovementSearch] = useState('');
  const [movementType, setMovementType] = useState('');
  const [movementDateFrom, setMovementDateFrom] = useState('');
  const [movementDateTo, setMovementDateTo] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [removingUnitId, setRemovingUnitId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const [pendingBarcodes, setPendingBarcodes] = useState<string[]>(
    savedDraft.pending,
  );
  const [discardedBarcodes, setDiscardedBarcodes] = useState<string[]>(
    savedDraft.discarded,
  );
  const [isTrashOpen, setIsTrashOpen] = useState(false);

  const [productId, setProductId] = useState(savedDraft.productId);
  const [warehouseId, setWarehouseId] = useState(savedDraft.warehouseId);
  const [quantity, setQuantity] = useState(savedDraft.quantity);
  const [receiveNote, setReceiveNote] = useState(savedDraft.receiveNote);
  const [scanBarcode, setScanBarcode] = useState('');
  const [scannedUnit, setScannedUnit] = useState<InventoryUnit | null>(null);
  const [transferBarcodes, setTransferBarcodes] = useState('');
  const [destinationWarehouseId, setDestinationWarehouseId] = useState('');
  const [transferNote, setTransferNote] = useState('');

  useEffect(() => {
    if (pendingBarcodes.length === 0 && discardedBarcodes.length === 0) {
      sessionStorage.removeItem('warehouse-receive-draft');
      return;
    }
    sessionStorage.setItem(
      'warehouse-receive-draft',
      JSON.stringify({
        pending: pendingBarcodes,
        discarded: discardedBarcodes,
        productId,
        warehouseId,
        quantity,
        receiveNote,
      }),
    );
  }, [
    pendingBarcodes,
    discardedBarcodes,
    productId,
    warehouseId,
    quantity,
    receiveNote,
  ]);

  const refreshData = useCallback(
    async (
      requestedInventoryPage = inventoryPage,
      requestedMovementPage = movementPage,
      requestedUnitFilters = unitFilters,
      requestedMovementFilters = movementFilters,
    ) => {
      const [unitResult, movementResult] = await Promise.all([
        getInventoryUnits(
          requestedInventoryPage,
          WAREHOUSE_PAGE_SIZE,
          requestedUnitFilters,
        ),
        getStockMovements(
          requestedMovementPage,
          WAREHOUSE_PAGE_SIZE,
          requestedMovementFilters,
        ),
      ]);
      setUnits(unitResult.data);
      setInventoryPage(unitResult.page);
      setInventoryTotal(unitResult.total);
      setMovements(movementResult.data);
      setMovementPage(movementResult.page);
      setMovementTotal(movementResult.total);
    },
    [inventoryPage, movementPage, unitFilters, movementFilters],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getWarehouses(),
      getWarehouseProducts(),
      getInventoryUnits(1),
      getStockMovements(1),
    ])
      .then(([warehouseData, productData, unitResult, movementResult]) => {
        if (cancelled) return;
        setWarehouses(warehouseData);
        setProducts(productData);
        setUnits(unitResult.data);
        setInventoryTotal(unitResult.total);
        setMovements(movementResult.data);
        setMovementTotal(movementResult.total);
        setWarehouseId((current) =>
          current && warehouseData.some((item) => item.id === current)
            ? current
            : (warehouseData.find((item) => item.isPrimary)?.id ??
              warehouseData[0]?.id ??
              ''),
        );
        setDestinationWarehouseId(
          warehouseData.find((item) => !item.isPrimary)?.id ??
            warehouseData[0]?.id ??
            '',
        );
        setProductId((current) =>
          current && productData.some((item) => item.id === current)
            ? current
            : (productData[0]?.id ?? ''),
        );
      })
      .catch(() => {
        if (!cancelled) setError(t('loadError'));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const prepareReceipt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pendingBarcodes.length || discardedBarcodes.length) {
      setError(t('draftAlreadyExists'));
      return;
    }
    const parsedQuantity = Number(quantity);
    if (
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity < 1 ||
      parsedQuantity > 5000
    ) {
      setError(t('invalidQuantity'));
      return;
    }
    if (!productId || !warehouseId) {
      setError(t('operationError'));
      return;
    }
    const generated = Array.from(
      { length: parsedQuantity },
      () => `FS-${crypto.randomUUID().replaceAll('-', '').toUpperCase()}`,
    );
    setPendingBarcodes(generated);
    setDiscardedBarcodes([]);
    setIsTrashOpen(false);
    setError(null);
    setNotice(t('draftBarcodesCreated', { count: generated.length }));
  };

  const confirmReceipt = async () => {
    if (!pendingBarcodes.length) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await receiveInventory({
        productId,
        warehouseId,
        quantity: pendingBarcodes.length,
        barcodes: pendingBarcodes,
        ...(receiveNote.trim() && { note: receiveNote.trim() }),
      });
      if (result.received !== pendingBarcodes.length) {
        throw new Error('Received barcode count does not match the draft');
      }
      setNotice(t('received', { count: result.received }));
      setPendingBarcodes([]);
      setDiscardedBarcodes([]);
      setReceiveNote('');
      await refreshData(1, 1);
    } catch {
      setError(t('operationError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleScan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const barcode = normalizeWarehouseBarcode(scanBarcode);
    if (!barcode) return;
    if (!isValidWarehouseBarcode(barcode)) {
      setError(t('invalidBarcode'));
      setScannedUnit(null);
      return;
    }
    setError(null);
    setScannedUnit(null);
    try {
      const unit = await scanInventoryUnit(barcode);
      if (normalizeWarehouseBarcode(unit.barcode) !== barcode)
        throw new Error('Barcode mismatch');
      setScanBarcode(barcode);
      setScannedUnit(unit);
    } catch {
      setError(t('scanError'));
    }
  };

  const handleTransfer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const barcodes = transferBarcodes
      .split(/[\s,;]+/)
      .map(normalizeWarehouseBarcode)
      .filter(Boolean);
    if (!barcodes.length) return;
    if (barcodes.length > 500) return setError(t('tooManyBarcodes'));
    if (barcodes.some((barcode) => !isValidWarehouseBarcode(barcode)))
      return setError(t('invalidBarcode'));
    if (new Set(barcodes).size !== barcodes.length)
      return setError(t('duplicateBarcodes'));
    setIsSaving(true);
    setError(null);
    try {
      const result = await transferInventoryUnits({
        barcodes,
        destinationWarehouseId,
        ...(transferNote.trim() && { note: transferNote.trim() }),
      });
      setNotice(t('transferred', { count: result.transferred }));
      setTransferBarcodes('');
      setTransferNote('');
      await refreshData(1, 1);
    } catch {
      setError(t('operationError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrintLabel = async (
    barcode: string,
    draftDetails?: { productName: string; warehouseName: string },
  ) => {
    setError(null);
    const normalized = normalizeWarehouseBarcode(barcode);
    if (!isValidWarehouseBarcode(normalized))
      return setError(t('invalidBarcode'));
    const printWindow = window.open('', '_blank', 'width=480,height=320');
    if (!printWindow) return setError(t('popupBlocked'));
    try {
      const label = draftDetails
        ? { format: 'CODE128' as const, value: normalized, ...draftDetails }
        : await getInventoryLabel(normalized);
      if (
        label.format !== 'CODE128' ||
        normalizeWarehouseBarcode(label.value) !== normalized
      ) {
        throw new Error('Invalid label response');
      }
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      let valid = false;
      JsBarcode(svg, normalized, {
        format: 'CODE128',
        width: 0.85,
        height: 38,
        displayValue: false,
        margin: 2,
        lineColor: '#111827',
        background: '#ffffff',
        valid: (value) => {
          valid = value;
        },
      });
      if (!valid || !svg.querySelector('rect'))
        throw new Error('Barcode is invalid');
      const barcodeSvg = new XMLSerializer().serializeToString(svg);
      printWindow.document.write(
        `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(normalized)}</title><style>@page{size:100mm 55mm;margin:2mm}*{box-sizing:border-box}html,body{margin:0;padding:0;font-family:Arial,sans-serif;color:#111827}.label{width:96mm;min-height:48mm;padding:3mm 4mm;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2mm}.name{max-width:88mm;font-size:11pt;font-weight:600;line-height:1.2;overflow-wrap:anywhere}.barcode{width:100%;max-height:32mm}.barcode svg{display:block;width:100%;height:auto;max-height:32mm}.value{font:8pt ui-monospace,monospace;letter-spacing:.2mm}.warehouse{font-size:8pt;color:#4b5563}@media screen{body{padding:12px;background:#f3f4f6}.label{margin:auto;background:white;border:1px solid #e5e7eb;border-radius:8px}}</style></head><body><div class="label"><div class="name">${escapeHtml(label.productName)}</div><div class="barcode">${barcodeSvg}</div><div class="value">${escapeHtml(normalized)}</div><div class="warehouse">${escapeHtml(label.warehouseName)}</div></div><script>window.onload=()=>window.print()</script></body></html>`,
      );
      printWindow.document.close();
    } catch {
      printWindow.close();
      setError(t('labelError'));
    }
  };

  const confirmAction = async () => {
    if (!confirmation) return;
    if (confirmation.kind === 'draft') {
      setPendingBarcodes((current) =>
        current.filter((code) => code !== confirmation.barcode),
      );
      setDiscardedBarcodes((current) => [confirmation.barcode, ...current]);
      setConfirmation(null);
      return;
    }
    if (confirmation.kind === 'trash') {
      setDiscardedBarcodes((current) =>
        current.filter((code) => code !== confirmation.barcode),
      );
      setConfirmation(null);
      return;
    }
    if (confirmation.kind === 'cancelDraft') {
      setPendingBarcodes([]);
      setDiscardedBarcodes([]);
      setConfirmation(null);
      return;
    }
    const unit = confirmation.unit;
    setRemovingUnitId(unit.id);
    setError(null);
    setNotice(null);
    try {
      await updateInventoryUnitStatus(unit.id, {
        status: 'WRITTEN_OFF',
        note: t('removeBarcodeNote'),
      });
      setNotice(t('barcodeRemoved'));
      await refreshData(inventoryPage, movementPage);
    } catch {
      setError(t('removeBarcodeError'));
    } finally {
      setRemovingUnitId(null);
      setConfirmation(null);
    }
  };

  const handleUnitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: UnitFilters = {
      ...(unitSearch.trim() && { search: unitSearch.trim() }),
      ...(unitStatus && { status: unitStatus as UnitFilters['status'] }),
      ...(unitDateFrom && { dateFrom: unitDateFrom }),
      ...(unitDateTo && { dateTo: unitDateTo }),
    };
    setUnitFilters(next);
    setError(null);
    try {
      await refreshData(1, movementPage, next, movementFilters);
    } catch {
      setError(t('loadError'));
    }
  };

  const handleMovementSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: MovementFilters = {
      ...(movementSearch.trim() && { search: movementSearch.trim() }),
      ...(movementType && { type: movementType }),
      ...(movementDateFrom && { dateFrom: movementDateFrom }),
      ...(movementDateTo && { dateTo: movementDateTo }),
    };
    setMovementFilters(next);
    setError(null);
    try {
      await refreshData(inventoryPage, 1, unitFilters, next);
    } catch {
      setError(t('loadError'));
    }
  };

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(value));
  const statusLabel = (status: string) =>
    t(`statuses.${status}` as 'statuses.IN_STOCK');
  const operationLabel = (type: string) =>
    t(`operations.${type}` as 'operations.RECEIVED');
  const activeWarehouse = warehouses.find((item) => item.id === warehouseId);
  const activeProduct = products.find((item) => item.id === productId);
  const inventoryPages = Math.max(
    1,
    Math.ceil(inventoryTotal / WAREHOUSE_PAGE_SIZE),
  );
  const movementPages = Math.max(
    1,
    Math.ceil(movementTotal / WAREHOUSE_PAGE_SIZE),
  );
  const inventoryFrom = inventoryTotal
    ? (inventoryPage - 1) * WAREHOUSE_PAGE_SIZE + 1
    : 0;
  const movementFrom = movementTotal
    ? (movementPage - 1) * WAREHOUSE_PAGE_SIZE + 1
    : 0;

  if (isLoading)
    return <p className="p-6 text-sm text-gray-600">{t('loading')}</p>;

  const nav: Array<{
    key: WarehouseSection;
    href:
      | '/admin/warehouse'
      | '/admin/warehouse/units'
      | '/admin/warehouse/history';
    label: string;
  }> = [
    { key: 'receive', href: '/admin/warehouse', label: t('navReceive') },
    { key: 'units', href: '/admin/warehouse/units', label: t('navUnits') },
    {
      key: 'history',
      href: '/admin/warehouse/history',
      label: t('navHistory'),
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-3 py-5 sm:px-6 sm:py-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            {t('eyebrow')}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900 sm:text-3xl">
            {t(
              section === 'receive'
                ? 'receiveTitle'
                : section === 'units'
                  ? 'inventoryTitle'
                  : 'historyTitle',
            )}
          </h1>
          <p className="mt-1 text-sm text-gray-600">{t('description')}</p>
        </div>
        <button
          type="button"
          onClick={() =>
            void refreshData().catch(() => setError(t('loadError')))
          }
          className="self-start rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 sm:self-auto"
        >
          {t('refresh')}
        </button>
      </header>

      <nav
        aria-label={t('sectionNavigation')}
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-gray-200 bg-gray-100 p-1.5 shadow-inner sm:gap-2"
      >
        {nav.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={section === item.key ? 'page' : undefined}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-center text-xs font-semibold transition sm:px-4 sm:text-sm ${section === item.key ? 'bg-white text-gray-950 shadow-sm ring-1 ring-black/5' : 'text-gray-600 hover:bg-white/70 hover:text-gray-950'}`}
          >
            <span
              aria-hidden="true"
              className={`size-2 shrink-0 rounded-full ${section === item.key ? 'bg-amber-500' : 'bg-gray-300'}`}
            />
            {item.label}
          </Link>
        ))}
      </nav>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700"
        >
          {notice}
        </p>
      )}

      {section === 'receive' && (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <StatCard label={t('unitsTotal')} value={inventoryTotal} />
            <StatCard label={t('warehouses')} value={warehouses.length} />
            <StatCard label={t('draftCount')} value={pendingBarcodes.length} />
          </section>
          <form
            onSubmit={prepareReceipt}
            className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6"
          >
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                {t('receiveTitle')}
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                {t('receiveDraftDescription')}
              </p>
            </div>
            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
              {t('product')}
              <CustomSelect
                value={productId}
                ariaLabel={t('product')}
                options={products.map((item) => ({
                  value: item.id,
                  label: item.name,
                }))}
                onChange={setProductId}
                disabled={pendingBarcodes.length + discardedBarcodes.length > 0}
                buttonClassName={fieldClassName}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                {t('warehouse')}
                <CustomSelect
                  value={warehouseId}
                  ariaLabel={t('warehouse')}
                  options={warehouses.map((item) => ({
                    value: item.id,
                    label: item.name,
                  }))}
                  onChange={setWarehouseId}
                  disabled={
                    pendingBarcodes.length + discardedBarcodes.length > 0
                  }
                  buttonClassName={fieldClassName}
                />
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                {t('quantity')}
                <input
                  className={fieldClassName}
                  type="number"
                  min="1"
                  max="5000"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  required
                />
              </label>
            </div>
            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
              {t('noteOptional')}
              <input
                className={fieldClassName}
                value={receiveNote}
                onChange={(event) => setReceiveNote(event.target.value)}
                maxLength={500}
              />
            </label>
            <button
              disabled={!products.length || !warehouses.length}
              className={buttonClassName}
            >
              {t('generateDraftBarcodes')}
            </button>
          </form>

          {(pendingBarcodes.length > 0 || discardedBarcodes.length > 0) && (
            <section className="space-y-4 rounded-2xl border border-amber-200 bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">
                    {t('draftTitle', { count: pendingBarcodes.length })}
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    {t('draftConfirmationHelp')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTrashOpen((open) => !open)}
                  className="rounded-xl border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700"
                >
                  {t('trash', { count: discardedBarcodes.length })}
                </button>
              </div>
              <div className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                {pendingBarcodes.length === 0 ? (
                  <p className="p-4 text-sm text-gray-500">
                    {t('noPendingBarcodes')}
                  </p>
                ) : (
                  pendingBarcodes.map((barcode) => (
                    <div
                      key={barcode}
                      className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <code className="break-all text-xs text-gray-700 sm:text-sm">
                        {barcode}
                      </code>
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handlePrintLabel(barcode, {
                              productName: activeProduct?.name ?? '',
                              warehouseName: activeWarehouse?.name ?? '',
                            })
                          }
                          className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium"
                        >
                          {t('print')}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmation({ kind: 'draft', barcode })
                          }
                          aria-label={t('discardDraftBarcode')}
                          className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700"
                        >
                          {t('moveToTrash')}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
              {isTrashOpen && (
                <div className="space-y-3 rounded-xl bg-gray-50 p-4">
                  <div>
                    <h3 className="font-semibold text-gray-900">
                      {t('trashTitle')}
                    </h3>
                    <p className="text-sm text-gray-500">
                      {t('trashDescription')}
                    </p>
                  </div>
                  {discardedBarcodes.length === 0 ? (
                    <p className="text-sm text-gray-500">{t('trashEmpty')}</p>
                  ) : (
                    discardedBarcodes.map((barcode) => (
                      <div
                        key={barcode}
                        className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <code className="break-all text-xs text-gray-600">
                          {barcode}
                        </code>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setDiscardedBarcodes((items) =>
                                items.filter((item) => item !== barcode),
                              );
                              setPendingBarcodes((items) => [
                                ...items,
                                barcode,
                              ]);
                            }}
                            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                          >
                            {t('restore')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmation({ kind: 'trash', barcode })
                            }
                            className="rounded-lg px-3 py-2 text-sm text-red-700"
                          >
                            {t('deletePermanently')}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
              <div className="flex flex-col gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmation({ kind: 'cancelDraft' })}
                  className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700"
                >
                  {t('cancelDraft')}
                </button>
                <button
                  type="button"
                  disabled={isSaving || pendingBarcodes.length === 0}
                  onClick={() => void confirmReceipt()}
                  className={buttonClassName}
                >
                  {isSaving
                    ? t('saving')
                    : t('confirmReceipt', { count: pendingBarcodes.length })}
                </button>
              </div>
            </section>
          )}

          <section className="grid gap-5 xl:grid-cols-2">
            <form
              onSubmit={handleScan}
              className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6"
            >
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {t('scanTitle')}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {t('scanDescription')}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  className={fieldClassName}
                  value={scanBarcode}
                  onChange={(event) => setScanBarcode(event.target.value)}
                  placeholder="FS-…"
                  aria-label={t('barcode')}
                />
                <button className={buttonClassName}>{t('find')}</button>
              </div>
              {scannedUnit && (
                <div className="rounded-xl bg-gray-50 p-4 text-sm">
                  <p className="font-semibold text-gray-900">
                    {scannedUnit.product.name}
                  </p>
                  <p className="mt-1 break-all text-gray-600">
                    {scannedUnit.barcode}
                  </p>
                  <p className="mt-1 text-gray-600">
                    {scannedUnit.warehouse.name} ·{' '}
                    {statusLabel(scannedUnit.status)}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handlePrintLabel(scannedUnit.barcode)}
                    className="mt-3 font-medium text-amber-800 hover:underline"
                  >
                    {t('printLabel')}
                  </button>
                </div>
              )}
            </form>
            <form
              onSubmit={handleTransfer}
              className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6"
            >
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {t('transferTitle')}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {t('transferDescription')}
                </p>
              </div>
              <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                {t('barcodes')}
                <textarea
                  className={fieldClassName}
                  rows={3}
                  value={transferBarcodes}
                  onChange={(event) => setTransferBarcodes(event.target.value)}
                  placeholder="FS-…"
                  required
                />
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                {t('destination')}
                <CustomSelect
                  value={destinationWarehouseId}
                  ariaLabel={t('destination')}
                  options={warehouses.map((item) => ({
                    value: item.id,
                    label: item.name,
                  }))}
                  onChange={setDestinationWarehouseId}
                  buttonClassName={fieldClassName}
                />
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                {t('noteOptional')}
                <input
                  className={fieldClassName}
                  value={transferNote}
                  onChange={(event) => setTransferNote(event.target.value)}
                  maxLength={500}
                />
              </label>
              <button
                disabled={isSaving || warehouses.length < 2}
                className={buttonClassName}
              >
                {isSaving ? t('saving') : t('transfer')}
              </button>
            </form>
          </section>
        </>
      )}

      {section === 'units' && (
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6">
          <form
            onSubmit={(event) => void handleUnitSearch(event)}
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
          >
            <input
              className={fieldClassName}
              value={unitSearch}
              onChange={(event) => setUnitSearch(event.target.value)}
              placeholder={t('searchUnitsPlaceholder')}
              aria-label={t('search')}
            />
            <CustomSelect
              value={unitStatus}
              ariaLabel={t('status')}
              options={[
                { value: '', label: t('allStatuses') },
                ...(
                  [
                    'IN_STOCK',
                    'RESERVED',
                    'SOLD',
                    'WRITTEN_OFF',
                    'LOST',
                  ] as const
                ).map((status) => ({
                  value: status,
                  label: statusLabel(status),
                })),
              ]}
              onChange={setUnitStatus}
              buttonClassName={fieldClassName}
            />
            <label className="space-y-1 text-xs text-gray-500">
              {t('dateFrom')}
              <input
                className={fieldClassName}
                type="date"
                value={unitDateFrom}
                onChange={(event) => setUnitDateFrom(event.target.value)}
              />
            </label>
            <label className="space-y-1 text-xs text-gray-500">
              {t('dateTo')}
              <input
                className={fieldClassName}
                type="date"
                min={unitDateFrom || undefined}
                value={unitDateTo}
                onChange={(event) => setUnitDateTo(event.target.value)}
              />
            </label>
            <button className={`${buttonClassName} self-end`}>
              {t('search')}
            </button>
          </form>
          <p className="text-sm text-gray-500">
            {t('paginationSummary', {
              from: inventoryFrom,
              to: inventoryFrom + units.length - (inventoryTotal ? 1 : 0),
              total: inventoryTotal,
            })}
          </p>
          {units.length === 0 ? (
            <p className="rounded-xl bg-gray-50 p-5 text-sm text-gray-500">
              {t('emptyInventory')}
            </p>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {units.map((unit) => (
                  <article
                    key={unit.id}
                    className="space-y-2 rounded-xl border border-gray-200 p-4"
                  >
                    <p className="font-semibold text-gray-900">
                      {unit.product.name}
                    </p>
                    <code className="block break-all text-xs text-gray-600">
                      {unit.barcode}
                    </code>
                    <p className="text-sm text-gray-600">
                      {unit.warehouse.name} · {statusLabel(unit.status)}
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatDate(unit.createdAt)}
                    </p>
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => void handlePrintLabel(unit.barcode)}
                        className="text-sm font-medium text-amber-800"
                      >
                        {t('print')}
                      </button>
                      {unit.status === 'IN_STOCK' && (
                        <button
                          type="button"
                          disabled={removingUnitId !== null}
                          onClick={() =>
                            setConfirmation({ kind: 'unit', unit })
                          }
                          aria-label={t('removeBarcode')}
                          title={t('removeBarcode')}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-700 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <TrashIcon />
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full table-fixed text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="w-[24%] px-3 py-3">{t('product')}</th>
                      <th className="w-[25%] px-3 py-3">{t('barcode')}</th>
                      <th className="w-[17%] px-3 py-3">{t('warehouse')}</th>
                      <th className="w-[13%] px-3 py-3">{t('status')}</th>
                      <th className="w-[13%] px-3 py-3">{t('date')}</th>
                      <th className="w-[8%] px-3 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {units.map((unit) => (
                      <tr key={unit.id}>
                        <td className="break-words px-3 py-3 font-medium text-gray-900">
                          {unit.product.name}
                        </td>
                        <td className="break-all px-3 py-3 font-mono text-xs text-gray-600">
                          {unit.barcode}
                        </td>
                        <td className="break-words px-3 py-3 text-gray-600">
                          {unit.warehouse.name}
                        </td>
                        <td className="break-words px-3 py-3 text-gray-600">
                          {statusLabel(unit.status)}
                        </td>
                        <td className="px-3 py-3 text-gray-500">
                          {formatDate(unit.createdAt)}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handlePrintLabel(unit.barcode)
                              }
                              className="text-amber-800"
                            >
                              {t('print')}
                            </button>
                            {unit.status === 'IN_STOCK' && (
                              <button
                                type="button"
                                disabled={removingUnitId !== null}
                                onClick={() =>
                                  setConfirmation({ kind: 'unit', unit })
                                }
                                aria-label={t('removeBarcode')}
                                title={t('removeBarcode')}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-700 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <TrashIcon />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <Pagination
            page={inventoryPage}
            pages={inventoryPages}
            onChange={(page) =>
              void refreshData(page, movementPage).catch(() =>
                setError(t('loadError')),
              )
            }
            label={t('pageOf', {
              page: inventoryPage,
              totalPages: inventoryPages,
            })}
            previous={t('previousPage')}
            next={t('nextPage')}
          />
        </section>
      )}

      {section === 'history' && (
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6">
          <form
            onSubmit={(event) => void handleMovementSearch(event)}
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
          >
            <input
              className={fieldClassName}
              value={movementSearch}
              onChange={(event) => setMovementSearch(event.target.value)}
              placeholder={t('searchHistoryPlaceholder')}
              aria-label={t('search')}
            />
            <CustomSelect
              value={movementType}
              ariaLabel={t('operation')}
              options={[
                { value: '', label: t('allOperations') },
                ...[
                  'OPENING_BALANCE',
                  'RECEIVED',
                  'TRANSFERRED',
                  'RESERVED',
                  'RELEASED',
                  'SOLD',
                  'WRITTEN_OFF',
                  'LOST',
                ].map((type) => ({
                  value: type,
                  label: operationLabel(type),
                })),
              ]}
              onChange={setMovementType}
              buttonClassName={fieldClassName}
            />
            <label className="space-y-1 text-xs text-gray-500">
              {t('dateFrom')}
              <input
                className={fieldClassName}
                type="date"
                value={movementDateFrom}
                onChange={(event) => setMovementDateFrom(event.target.value)}
              />
            </label>
            <label className="space-y-1 text-xs text-gray-500">
              {t('dateTo')}
              <input
                className={fieldClassName}
                type="date"
                min={movementDateFrom || undefined}
                value={movementDateTo}
                onChange={(event) => setMovementDateTo(event.target.value)}
              />
            </label>
            <button className={`${buttonClassName} self-end`}>
              {t('search')}
            </button>
          </form>
          <p className="text-sm text-gray-500">
            {t('paginationSummary', {
              from: movementFrom,
              to: movementFrom + movements.length - (movementTotal ? 1 : 0),
              total: movementTotal,
            })}
          </p>
          {movements.length === 0 ? (
            <p className="rounded-xl bg-gray-50 p-5 text-sm text-gray-500">
              {t('emptyHistory')}
            </p>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {movements.map((item) => (
                  <article
                    key={item.id}
                    className="space-y-2 rounded-xl border border-gray-200 p-4"
                  >
                    <p className="font-semibold text-gray-900">
                      {operationLabel(item.type)} ·{' '}
                      {item.productUnit.product.name}
                    </p>
                    <code className="block break-all text-xs text-gray-600">
                      {item.productUnit.barcode}
                    </code>
                    <p className="text-sm text-gray-600">
                      {item.fromWarehouse?.name ?? '—'}
                      {item.fromWarehouse && item.toWarehouse ? ' → ' : ''}
                      {item.toWarehouse?.name ?? ''}
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatDate(item.createdAt)} ·{' '}
                      {item.actor?.displayName ?? item.actor?.username ?? '—'}
                    </p>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full table-fixed text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="w-[16%] px-3 py-3">{t('date')}</th>
                      <th className="w-[18%] px-3 py-3">{t('operation')}</th>
                      <th className="w-[20%] px-3 py-3">{t('product')}</th>
                      <th className="w-[20%] px-3 py-3">{t('barcode')}</th>
                      <th className="w-[16%] px-3 py-3">{t('route')}</th>
                      <th className="w-[10%] px-3 py-3">{t('employee')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {movements.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-3 text-gray-500">
                          {formatDate(item.createdAt)}
                        </td>
                        <td className="break-words px-3 py-3 font-medium text-gray-800">
                          {operationLabel(item.type)}
                        </td>
                        <td className="break-words px-3 py-3 text-gray-700">
                          {item.productUnit.product.name}
                        </td>
                        <td className="break-all px-3 py-3 font-mono text-xs text-gray-600">
                          {item.productUnit.barcode}
                        </td>
                        <td className="break-words px-3 py-3 text-gray-600">
                          {item.fromWarehouse?.name ?? '—'}
                          {item.fromWarehouse && item.toWarehouse ? ' → ' : ''}
                          {item.toWarehouse?.name ?? ''}
                        </td>
                        <td className="break-words px-3 py-3 text-gray-600">
                          {item.actor?.displayName ??
                            item.actor?.username ??
                            '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <Pagination
            page={movementPage}
            pages={movementPages}
            onChange={(page) =>
              void refreshData(inventoryPage, page).catch(() =>
                setError(t('loadError')),
              )
            }
            label={t('pageOf', {
              page: movementPage,
              totalPages: movementPages,
            })}
            previous={t('previousPage')}
            next={t('nextPage')}
          />
        </section>
      )}

      {confirmation && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="warehouse-confirm-title"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
          >
            <h2
              id="warehouse-confirm-title"
              className="text-lg font-semibold text-gray-900"
            >
              {t(
                confirmation.kind === 'unit'
                  ? 'removeBarcode'
                  : confirmation.kind === 'trash'
                    ? 'deletePermanently'
                    : confirmation.kind === 'cancelDraft'
                      ? 'cancelDraft'
                      : 'moveToTrash',
              )}
            </h2>
            <p className="mt-2 break-words text-sm text-gray-600">
              {confirmation.kind === 'unit'
                ? t('removeBarcodeConfirm', {
                    barcode: confirmation.unit.barcode,
                  })
                : confirmation.kind === 'trash'
                  ? t('deleteDraftConfirm', { barcode: confirmation.barcode })
                  : confirmation.kind === 'cancelDraft'
                    ? t('cancelDraftConfirm')
                    : t('discardDraftConfirm', {
                        barcode: confirmation.barcode,
                      })}
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmation(null)}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={isSaving || removingUnitId !== null}
                onClick={() => void confirmAction()}
                className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {t('confirmDelete')}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-gray-900">{value}</p>
    </div>
  );
}

function TrashIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className="h-4 w-4"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 6.5h17M9 6.5V4.8c0-.7.6-1.3 1.3-1.3h3.4c.7 0 1.3.6 1.3 1.3v1.7m-9.5 0 .9 13c.1 1.1.9 1.9 2 1.9h6.2c1.1 0 1.9-.8 2-1.9l.9-13M10 10.5v6.8m4-6.8v6.8" />
    </svg>
  );
}

function Pagination({
  page,
  pages,
  label,
  previous,
  next,
  onChange,
}: {
  page: number;
  pages: number;
  label: string;
  previous: string;
  next: string;
  onChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-4">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40"
      >
        {previous}
      </button>
      <span className="text-center text-xs text-gray-500 sm:text-sm">
        {label}
      </span>
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
        className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40"
      >
        {next}
      </button>
    </div>
  );
}
