const WAREHOUSE_BARCODE_PATTERN = /^FS-[0-9A-F]{32}$/;

export const normalizeWarehouseBarcode = (value: string) =>
  value.trim().toUpperCase();

export const isValidWarehouseBarcode = (value: string) =>
  WAREHOUSE_BARCODE_PATTERN.test(normalizeWarehouseBarcode(value));
