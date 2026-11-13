'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CustomSelect } from '@/components/CustomSelect';
import { Link } from '@/i18n/navigation';
import {
  getInventoryUnits,
  getStockMovements,
  getWarehouseProducts,
  getWarehouses,
  receiveInventory,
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

export type WarehouseSection = 'receive' | 'units' | 'history';

const fieldClassName =
  'w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-900 focus:ring-2 focus:ring-amber-200';
const buttonClassName =
  'rounded-xl bg-gray-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50';

interface WarehouseDashboardProps {
  section: WarehouseSection;
}

type Confirmation = { kind: 'unit'; unit: InventoryUnit } | null;

export default function WarehouseDashboard({
  section,
}: WarehouseDashboardProps) {
  const t = useTranslations('Warehouse');
  const locale = useLocale();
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
  const [productId, setProductId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [receiveNote, setReceiveNote] = useState('');
  const [transferProductId, setTransferProductId] = useState('');
  const [sourceWarehouseId, setSourceWarehouseId] = useState('');
  const [transferQuantity, setTransferQuantity] = useState('1');
  const [destinationWarehouseId, setDestinationWarehouseId] = useState('');
  const [transferNote, setTransferNote] = useState('');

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
        const primaryWarehouseId =
          warehouseData.find((item) => item.isPrimary)?.id ??
          warehouseData[0]?.id ??
          '';
        setWarehouseId((current) =>
          current && warehouseData.some((item) => item.id === current)
            ? current
            : primaryWarehouseId,
        );
        setSourceWarehouseId(primaryWarehouseId);
        setDestinationWarehouseId(
          warehouseData.find((item) => item.id !== primaryWarehouseId)?.id ??
            '',
        );
        const firstProductId = productData[0]?.id ?? '';
        setProductId(firstProductId);
        setTransferProductId(firstProductId);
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

  const handleReceive = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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

    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await receiveInventory({
        productId,
        warehouseId,
        quantity: parsedQuantity,
        ...(receiveNote.trim() && { note: receiveNote.trim() }),
      });
      setNotice(t('received', { count: result.received }));
      setReceiveNote('');
      await refreshData(1, 1);
    } catch {
      setError(t('operationError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleTransfer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedQuantity = Number(transferQuantity);
    if (
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity < 1 ||
      parsedQuantity > 500
    ) {
      setError(t('transferQuantityError'));
      return;
    }
    if (!transferProductId || !sourceWarehouseId || !destinationWarehouseId) {
      setError(t('operationError'));
      return;
    }
    if (sourceWarehouseId === destinationWarehouseId) {
      setError(t('sameWarehouseError'));
      return;
    }

    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await transferInventoryUnits({
        productId: transferProductId,
        sourceWarehouseId,
        quantity: parsedQuantity,
        destinationWarehouseId,
        ...(transferNote.trim() && { note: transferNote.trim() }),
      });
      setNotice(t('transferred', { count: result.transferred }));
      setTransferNote('');
      await refreshData(1, 1);
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message === 'INSUFFICIENT_STOCK'
          ? t('insufficientStock')
          : t('operationError'),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const confirmAction = async () => {
    if (!confirmation) return;
    const unit = confirmation.unit;
    setRemovingUnitId(unit.id);
    setError(null);
    setNotice(null);
    try {
      await updateInventoryUnitStatus(unit.id, {
        status: 'WRITTEN_OFF',
        note: t('writeOffNote'),
      });
      setNotice(t('unitWrittenOff'));
      await refreshData(inventoryPage, movementPage);
    } catch {
      setError(t('writeOffError'));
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
    <div className="w-full space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            {t('eyebrow')}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-gray-900 sm:text-[1.75rem]">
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
          className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 sm:w-auto"
        >
          {t('refresh')}
        </button>
      </header>

      <nav
        aria-label={t('sectionNavigation')}
        className="grid grid-cols-1 gap-1.5 rounded-2xl border border-gray-200 bg-gray-100 p-1.5 shadow-inner sm:grid-cols-3 sm:gap-2"
      >
        {nav.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={section === item.key ? 'page' : undefined}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-center text-sm font-semibold leading-tight transition sm:px-4 ${section === item.key ? 'bg-white text-gray-950 shadow-sm ring-1 ring-black/5' : 'text-gray-600 hover:bg-white/70 hover:text-gray-950'}`}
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
          <section className="grid gap-3 sm:grid-cols-2">
            <StatCard label={t('unitsTotal')} value={inventoryTotal} />
            <StatCard label={t('warehouses')} value={warehouses.length} />
          </section>
          <section className="grid gap-5 xl:grid-cols-2">
            <form
              onSubmit={(event) => void handleReceive(event)}
              className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:grid-cols-2 sm:p-5"
            >
              <div className="sm:col-span-2">
                <h2 className="text-lg font-semibold text-gray-900">
                  {t('receiveTitle')}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {t('receiveDescription')}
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
                  buttonClassName={fieldClassName}
                />
              </label>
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
                disabled={isSaving || !products.length || !warehouses.length}
                className={`${buttonClassName} w-full sm:col-span-2 sm:w-auto sm:justify-self-end`}
              >
                {isSaving ? t('saving') : t('receive')}
              </button>
            </form>

            <form
              onSubmit={(event) => void handleTransfer(event)}
              className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:grid-cols-2 sm:p-5"
            >
              <div className="sm:col-span-2">
                <h2 className="text-lg font-semibold text-gray-900">
                  {t('transferTitle')}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {t('transferDescription')}
                </p>
              </div>
              <label className="block space-y-1.5 text-sm font-medium text-gray-700 sm:col-span-2">
                {t('product')}
                <CustomSelect
                  value={transferProductId}
                  ariaLabel={t('product')}
                  options={products.map((item) => ({
                    value: item.id,
                    label: item.name,
                  }))}
                  onChange={setTransferProductId}
                  buttonClassName={fieldClassName}
                />
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                {t('sourceWarehouse')}
                <CustomSelect
                  value={sourceWarehouseId}
                  ariaLabel={t('sourceWarehouse')}
                  options={warehouses.map((item) => ({
                    value: item.id,
                    label: item.name,
                  }))}
                  onChange={(nextWarehouseId) => {
                    setSourceWarehouseId(nextWarehouseId);
                    if (destinationWarehouseId === nextWarehouseId) {
                      setDestinationWarehouseId(
                        warehouses.find((item) => item.id !== nextWarehouseId)
                          ?.id ?? '',
                      );
                    }
                  }}
                  buttonClassName={fieldClassName}
                />
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                {t('destination')}
                <CustomSelect
                  value={destinationWarehouseId}
                  ariaLabel={t('destination')}
                  options={warehouses
                    .filter((item) => item.id !== sourceWarehouseId)
                    .map((item) => ({ value: item.id, label: item.name }))}
                  onChange={setDestinationWarehouseId}
                  buttonClassName={fieldClassName}
                />
              </label>
              <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                {t('quantity')}
                <input
                  className={fieldClassName}
                  type="number"
                  min="1"
                  max="500"
                  value={transferQuantity}
                  onChange={(event) => setTransferQuantity(event.target.value)}
                  required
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
                disabled={isSaving || warehouses.length < 2 || !products.length}
                className={`${buttonClassName} w-full sm:col-span-2 sm:w-auto sm:justify-self-end`}
              >
                {isSaving ? t('saving') : t('transfer')}
              </button>
            </form>
          </section>
        </>
      )}

      {section === 'units' && (
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-3 sm:p-4">
          <form
            onSubmit={(event) => void handleUnitSearch(event)}
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
          >
            <label className="block space-y-1 text-xs text-gray-500">
              {t('product')}
              <input
                className={fieldClassName}
                value={unitSearch}
                onChange={(event) => setUnitSearch(event.target.value)}
                placeholder={t('searchUnitsPlaceholder')}
                aria-label={t('product')}
              />
            </label>
            <div className="space-y-1">
              <span className="block text-xs text-gray-500">{t('status')}</span>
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
            </div>
            <label className="block space-y-1 text-xs text-gray-500">
              {t('dateFrom')}
              <input
                className={fieldClassName}
                type="date"
                value={unitDateFrom}
                onChange={(event) => setUnitDateFrom(event.target.value)}
              />
            </label>
            <label className="block space-y-1 text-xs text-gray-500">
              {t('dateTo')}
              <input
                className={fieldClassName}
                type="date"
                min={unitDateFrom || undefined}
                value={unitDateTo}
                onChange={(event) => setUnitDateTo(event.target.value)}
              />
            </label>
            <button className={`${buttonClassName} w-full self-end`}>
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
                    <p className="text-sm text-gray-600">
                      {unit.warehouse.name} · {statusLabel(unit.status)}
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatDate(unit.createdAt)}
                    </p>
                    {unit.status === 'IN_STOCK' && (
                      <button
                        type="button"
                        disabled={removingUnitId !== null}
                        onClick={() => setConfirmation({ kind: 'unit', unit })}
                        aria-label={t('writeOffUnit')}
                        title={t('writeOffUnit')}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-700 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <WriteOffIcon />
                      </button>
                    )}
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full table-fixed text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="w-[32%] px-3 py-3">{t('product')}</th>
                      <th className="w-[25%] px-3 py-3">{t('warehouse')}</th>
                      <th className="w-[18%] px-3 py-3">{t('status')}</th>
                      <th className="w-[17%] px-3 py-3">{t('date')}</th>
                      <th className="w-[8%] px-3 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {units.map((unit) => (
                      <tr key={unit.id}>
                        <td className="break-words px-3 py-3 font-medium text-gray-900">
                          {unit.product.name}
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
                            {unit.status === 'IN_STOCK' && (
                              <button
                                type="button"
                                disabled={removingUnitId !== null}
                                onClick={() =>
                                  setConfirmation({ kind: 'unit', unit })
                                }
                                aria-label={t('writeOffUnit')}
                                title={t('writeOffUnit')}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-700 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <WriteOffIcon />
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
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-3 sm:p-4">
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
                      <th className="w-[24%] px-3 py-3">{t('product')}</th>
                      <th className="w-[24%] px-3 py-3">{t('route')}</th>
                      <th className="w-[18%] px-3 py-3">{t('employee')}</th>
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
              {t('writeOffUnit')}
            </h2>
            <p className="mt-2 break-words text-sm text-gray-600">
              {t('writeOffUnitConfirm', {
                product: confirmation.unit.product.name,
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

function WriteOffIcon() {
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
      <path d="M4 7h16M9 7V4.8c0-.7.6-1.3 1.3-1.3h3.4c.7 0 1.3.6 1.3 1.3V7m-9.5 0 .9 13c.1 1.1.9 1.9 2 1.9h6.2c1.1 0 1.9-.8 2-1.9l.9-13M10 11v6m4-6v6" />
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
