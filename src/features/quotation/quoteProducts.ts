import type { Quote } from './types';

export type CopyRow = {
  remove?: boolean;
  quantity?: string;
  unitPrice?: string;
  note?: string;
};

export function copyChanges(quote: Quote, rows: Record<number, CopyRow>) {
  const removeProducts: { product: string }[] = [];
  const productEdits: { product: string; quantity?: number; unitPrice?: number; note?: string }[] = [];
  quote.lines.forEach((_, index) => {
    const row = rows[index];
    if (!row) return;
    // The server resolves selectors against the original, one-based line order.
    const product = String(index + 1);
    if (row.remove) {
      removeProducts.push({ product });
      return;
    }
    const quantity = quote.kind !== 'customer' && row.quantity?.trim() ? Number(row.quantity) : undefined;
    const unitPrice = row.unitPrice?.trim() ? Number(row.unitPrice) : undefined;
    if (quantity !== undefined && !(quantity > 0 && quantity <= 1e6)) {
      throw new Error('Dòng ' + product + ' cần số lượng lớn hơn 0 và không quá 1.000.000.');
    }
    if (unitPrice !== undefined && !(unitPrice >= 0 && unitPrice <= 1e12)) {
      throw new Error('Dòng ' + product + ' cần đơn giá từ 0 đến 1.000.000.000.000.');
    }
    if (quantity !== undefined || unitPrice !== undefined || row.note !== undefined) {
      productEdits.push({
        product,
        ...(quantity !== undefined && { quantity }),
        ...(unitPrice !== undefined && { unitPrice }),
        ...(row.note !== undefined && { note: row.note.trim() }),
      });
    }
  });
  if (removeProducts.length === quote.lines.length && !quote.missingProducts?.length) {
    throw new Error('Chứng từ cần ít nhất một sản phẩm.');
  }
  return {
    ...(removeProducts.length && { removeProducts }),
    ...(productEdits.length && { productEdits }),
  };
}


// Reuse the key after a lost response, but never for a different set of edits.
export function createCloneKeys() {
  const attempts = new Map<string, string>();
  return (payload: string) => {
    const previous = attempts.get(payload);
    if (previous) return previous;
    const key = Date.now() + '-' + Math.random().toString(36).slice(2, 14);
    attempts.set(payload, key);
    return key;
  };
}
