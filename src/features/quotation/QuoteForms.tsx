import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { FullScreenFormModal } from '@/components/FullScreenFormModal';
import { HrFormInputRow, HrFormSectionTitle, HrFormSelectRow, HrFormSwitchRow } from '@/features/hr/components/HrFormFields';
import { createCloneKeys, copyChanges, type CopyRow } from './quoteProducts';
import { colors } from '@/theme/colors';
import { cloneQuote, loadCatalog, loadQuoteTemplates, reviewClone, type CloneReview, type Recipient } from './quotationApi';
import type { CatalogItem, Quote, QuoteTemplate, QuotationScope } from './types';

type DocumentProps = { scope: QuotationScope; quote: Quote; onClose: () => void };
const message = (e: unknown) => e instanceof Error ? e.message : 'Không thể xử lý yêu cầu.';
const money = (n: number, currency: string) => n.toLocaleString('vi-VN') + ' ' + currency;

function RecipientFields({ value, set }: { value: Recipient; set: (value: Recipient) => void }) {
  return <>
    <HrFormInputRow label="Tên khách hàng *" maxLength={250} value={value.customerName} onChangeText={customerName => set({ ...value, customerName })} />
    <HrFormInputRow label="Điện thoại" keyboardType="phone-pad" maxLength={50} value={value.customerPhone} onChangeText={customerPhone => set({ ...value, customerPhone })} />
    <HrFormInputRow label="Email" autoCapitalize="none" keyboardType="email-address" maxLength={250} value={value.customerEmail} onChangeText={customerEmail => set({ ...value, customerEmail })} />
  </>;
}

export function CloneForm({ scope, quote, onClose, onCreated }: DocumentProps & {
  onCreated: (copy: Quote, warning?: string) => void;
}) {
  const customer = quote.kind === 'customer';
  const [recipient, setRecipient] = useState({ customerName: '', customerPhone: '', customerEmail: '' });
  const [review, setReview] = useState<CloneReview>();
  const [templates, setTemplates] = useState<QuoteTemplate[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [shipping, setShipping] = useState('');
  const [copyNotes, setCopyNotes] = useState(false);
  const [useCurrentPrices, setUseCurrentPrices] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edits, setEdits] = useState<Record<number, CopyRow>>({});
  const [expanded, setExpanded] = useState<number>();
  const submitting = useRef(false);
  const [cloneKey] = useState(createCloneKeys);
  const needsFee = !customer && (quote.shippingFee ?? 0) > 0;
  const notes = quote.lines.filter(line => line.attributes?.['Ghi chú']);
  useEffect(() => {
    let active = true;
    void reviewClone(scope, quote).then(async data => {
      const options = customer && data.templateMissing ? await loadQuoteTemplates(scope, 'quote') : null;
      if (active) {
        setTemplates(options?.templates ?? []);
        setReview(data);
      }
    }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [scope, quote, customer]);

  async function save() {
    if (!review || submitting.current) return;
    if (!recipient.customerName.trim()) return setError('Nhập tên khách hàng mới.');
    if (needsFee && (!shipping.trim() || !Number.isFinite(Number(shipping)) || Number(shipping) < 0)) return setError('Nhập phí vận chuyển hoặc 0 nếu miễn phí.');
    if (customer && review.templateMissing && !templateId) return setError('Chọn mẫu báo giá thay thế.');
    submitting.current = true;
    setError('');
    setBusy(true);
    try {
      const payload = {
        ...recipient, ...copyChanges(quote, edits), priceVersion: review.version, copyNotes, useCurrentPrices,
        ...(templateId && { templateId }), ...(needsFee && { shippingFee: Number(shipping) }),
      };
      const idempotencyKey = cloneKey(JSON.stringify([scope, quote._id, quote.updatedAt, payload]));
      const result = await cloneQuote(scope, quote, { ...payload, idempotencyKey });
      onCreated(result.quote, result.exportWarning);
    } catch (e) { setError(message(e)); }
    finally { submitting.current = false; setBusy(false); }
  }

  return <FullScreenFormModal visible title={'Nhân bản ' + quote.quoteNumber} onClose={() => !busy && onClose()} saving={busy} onSave={review ? save : undefined} saveLabel="Tạo bản sao">
    <Text style={styles.copy}>Bản gốc của {quote.customerName} được giữ nguyên. Bản sao mặc định dùng đơn giá gốc.</Text>
    <RecipientFields value={recipient} set={setRecipient} />
    {!review && !error && <ActivityIndicator color={colors.primary} />}
    {review?.templateMissing && (customer ? templates.length ?
      <HrFormSelectRow label="Mẫu thay thế" sheetTitle="Chọn mẫu báo giá" value={templateId} options={templates.map(t => ({ value: t.id, label: t.name || t.originalFilename }))} onSelect={setTemplateId} />
      : <Text style={styles.error}>Hãy tải lên mẫu báo giá trước khi nhân bản.</Text>
      : <Text style={styles.copy}>Mẫu gốc không khả dụng. Dự toán sẽ dùng mẫu Excel mặc định.</Text>)}
    {needsFee && <>
      <HrFormInputRow label="Phí vận chuyển *" placeholder="0 nếu miễn phí" value={shipping} keyboardType="decimal-pad" onChangeText={setShipping} />
      <Pressable onPress={() => setShipping(String(quote.shippingFee))}><Text style={styles.link}>Giữ phí cũ {money(quote.shippingFee!, quote.currency)}</Text></Pressable>
    </>}
    {review?.canReadPrices === false && <Text style={styles.copy}>Bạn chưa có quyền xem bảng giá. Bản sao giữ đơn giá gốc.</Text>}
    {review && review.canReadPrices !== false && !!review.changes.length && <>
      <HrFormSectionTitle title="Đối chiếu đơn giá" />
      {review.changes.map(row => <Text key={row.index} style={styles.copy}>{row.name} · {money(row.oldPrice, row.currency)} → {row.price == null ? 'Giữ giá gốc' : money(row.price, row.currency)}</Text>)}
      {review.changes.some(row => row.price != null) && <HrFormSwitchRow label="Dùng giá hiện hành khi có" value={useCurrentPrices} onValueChange={setUseCurrentPrices} />}
    </>}
    {!!notes.length && <>
      <HrFormSectionTitle title="Ghi chú của khách cũ" />
      {notes.map((line, i) => <Text key={i} style={styles.copy}>{line.name} · {line.attributes?.['Ghi chú']}</Text>)}
      <HrFormSwitchRow label="Sao chép ghi chú" value={copyNotes} onValueChange={setCopyNotes} />
    </>}
    {review && !!quote.lines.length && <>
      <HrFormSectionTitle title="Sản phẩm trên bản sao" />
      {quote.lines.map((line, index) => {
        const row = edits[index] ?? {};
        const update = (change: CopyRow) => setEdits(prev => ({ ...prev, [index]: { ...prev[index], ...change } }));
        const price = (useCurrentPrices && review.canReadPrices !== false ? review.changes.find(c => c.index === index)?.price : null) ?? line.unitPrice;
        return <View key={index} style={styles.row}>
          <Pressable onPress={() => setExpanded(expanded === index ? undefined : index)}>
            <Text style={styles.link}>{index + 1}. {line.name} · {expanded === index ? 'Thu gọn' : 'Chỉnh sửa'}</Text>
            <Text style={styles.copy}>{row.remove ? 'Đã bỏ khỏi bản sao' :
              (customer ? '' : (row.quantity || line.quantity) + ' ' + line.unit + ' × ') + money(row.unitPrice ? Number(row.unitPrice) : price, line.currency)}</Text>
          </Pressable>
          {expanded === index && <>
            <HrFormSwitchRow label="Bỏ khỏi bản sao" value={!!row.remove} onValueChange={remove => update({ remove })} />
            {!row.remove && <>
              {!customer && <HrFormInputRow label="Số lượng mới" keyboardType="decimal-pad" placeholder={String(line.quantity)} value={row.quantity ?? ''} onChangeText={v => update({ quantity: v.replace(',', '.') })} />}
              <HrFormInputRow label="Đơn giá mới" keyboardType="decimal-pad" placeholder={String(price)} value={row.unitPrice ?? ''} onChangeText={v => update({ unitPrice: v.replace(',', '.') })} />
              <HrFormInputRow label="Ghi chú" maxLength={500} value={row.note ?? (copyNotes ? line.attributes?.['Ghi chú'] ?? '' : '')} onChangeText={note => update({ note })} />
            </>}
          </>}
        </View>;
      })}
    </>}
    {!!error && <Text style={styles.error}>{error}</Text>}
  </FullScreenFormModal>;
}

export type ProductRow = { item: CatalogItem; quantity: string; note: string };

export function ProductPicker({ catalog, rows, setRows, exclude = [], currency, customer = false }: {
  catalog: CatalogItem[]; rows: ProductRow[]; setRows: (rows: ProductRow[]) => void;
  exclude?: string[]; currency?: string; customer?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(30);
  const unit = currency || rows[0]?.item.currency;
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const selected = new Set([...exclude, ...rows.map(row => row.item._id)]);
  const options = catalog.filter(item => item.active && !selected.has(item._id) && (!unit || item.currency === unit)
    && (!item.effectiveFrom || item.effectiveFrom <= today) && (!item.effectiveTo || item.effectiveTo >= today)
    && [item.name, item.sku, item.description].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const update = (row: ProductRow, change: Partial<ProductRow>) => setRows(rows.map(r => r === row ? { ...r, ...change } : r));
  return <>
    <HrFormSectionTitle title={'Đã chọn (' + rows.length + ')'} />
    {rows.map(row => <View key={row.item._id} style={styles.row}>
      <Text style={styles.copy}>{row.item.name} · {money(row.item.price, row.item.currency)}/{row.item.unit}</Text>
      {!customer && <HrFormInputRow label="Số lượng" value={row.quantity} keyboardType="decimal-pad" onChangeText={value => update(row, { quantity: value.replace(',', '.') })} />}
      <HrFormInputRow label="Ghi chú" value={row.note} maxLength={500} onChangeText={note => update(row, { note })} />
      <Pressable onPress={() => setRows(rows.filter(r => r !== row))}><Text style={styles.link}>Bỏ chọn</Text></Pressable>
    </View>)}
    {selected.size >= 100 ? <Text style={styles.copy}>Tối đa 100 sản phẩm.</Text> : <>
      <HrFormInputRow label="Bảng giá" placeholder="Tìm tên hoặc mã sản phẩm" value={query} onChangeText={v => { setQuery(v); setLimit(30); }} />
      {options.slice(0, limit).map(item => <Pressable key={item._id} style={styles.row} onPress={() => setRows([...rows, { item, quantity: '1', note: '' }])}>
        <Text style={styles.link}>＋ {item.name}</Text>
        <Text style={styles.copy}>{item.sku} · {money(item.price, item.currency)}/{item.unit}</Text>
      </Pressable>)}
      {!options.length && <Text style={styles.copy}>Không còn sản phẩm phù hợp.</Text>}
      {options.length > limit && <Pressable onPress={() => setLimit(limit + 30)}><Text style={styles.link}>Xem thêm</Text></Pressable>}
    </>}
  </>;
}

const styles = StyleSheet.create({
  copy: { color: colors.ink, paddingVertical: 8, lineHeight: 20 },
  link: { color: colors.primary, paddingVertical: 10, fontWeight: '600' },
  error: { color: '#B42318', paddingVertical: 12 },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#CBD5E1', paddingVertical: 4 },
});


export type EditorTarget = 'recipient' | 'add' | number;
export function DraftForm({ scope, quote, quantities, target, onClose, onSave, busy }: DocumentProps & {
  quantities: Record<string, string>; target: EditorTarget; busy: boolean; onSave: (changes: Record<string, unknown>) => void;
}) {
  const customer = quote.kind === 'customer';
  const line = typeof target === 'number' ? quote.lines[target] : undefined;
  const [recipient, setRecipient] = useState({
    customerName: quote.customerName, customerPhone: quote.customerPhone ?? '', customerEmail: quote.customerEmail ?? '',
  });
  const [name, setName] = useState(line?.name ?? '');
  const [description, setDescription] = useState(line?.description ?? '');
  const [unit, setUnit] = useState(line?.unit ?? '');
  const [price, setPrice] = useState(String(line?.unitPrice ?? ''));
  const [quantity, setQuantity] = useState(line ? quantities[line.catalogItemId] ?? String(line.quantity) : '1');
  const [note, setNote] = useState(line?.attributes?.['Ghi chú'] ?? '');
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (target !== 'add') return;
    let active = true;
    void loadCatalog(scope).then(items => { if (active) setCatalog(items); })
      .catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [target, scope]);

  function save() {
    if (busy) return;
    if (target === 'recipient') {
      if (!recipient.customerName.trim()) return setError('Nhập tên khách hàng.');
      return onSave({ customerInfo: recipient });
    }
    const fields = { name: name.trim(), description: description.trim(), unit: unit.trim(), unitPrice: Number(price), note: note.trim() };
    if (line && (!fields.name || !fields.unit || !price.trim() || !(fields.unitPrice >= 0 && fields.unitPrice <= 1e12))) {
      return setError('Nhập tên, đơn vị và đơn giá từ 0 đến 1.000.000.000.000.');
    }
    if (!line && !rows.length) return setError('Chọn sản phẩm để thêm.');
    const additions = rows.map(({ item, note }) => ({ catalogItemId: item._id, catalogUpdatedAt: item.updatedAt || item.createdAt, note: note.trim() }));
    if (customer) return onSave({ customerProduct: line ? { index: target, catalogItemId: line.catalogItemId, fields } : { additions } });
    if (![quantity, ...rows.map(r => r.quantity)].every(q => Number(q) > 0 && Number(q) <= 1e6)) {
      return setError('Số lượng phải lớn hơn 0 và không quá 1.000.000.');
    }
    const items = quote.lines.filter(l => l.source !== 'supplemental').map(l => ({
      catalogItemId: l.catalogItemId, quantity: l === line ? Number(quantity) : Number(quantities[l.catalogItemId] ?? l.quantity), ...(l === line && { product: fields }),
    }));
    onSave({ editProducts: true, items: [...items, ...additions.map(({ note, ...item }, i) => ({
      ...item, unit: rows[i].item.unit, quantity: Number(rows[i].quantity), ...(note && { product: { note } }),
    }))] });
  }

  return <FullScreenFormModal visible title={target === 'recipient' ? 'Sửa khách hàng' : line ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}
    onClose={() => !busy && onClose()} onSave={save} saving={busy} saveLabel="Lưu">
    {target === 'recipient' ? <RecipientFields value={recipient} set={setRecipient} /> : line ? <>
      <HrFormInputRow label="Tên sản phẩm" value={name} onChangeText={setName} />
      <HrFormInputRow label="Mô tả" multiline value={description} onChangeText={setDescription} />
      <HrFormInputRow label="Đơn vị" value={unit} onChangeText={setUnit} />
      {!customer && <HrFormInputRow label="Số lượng" value={quantity} keyboardType="decimal-pad" onChangeText={v => setQuantity(v.replace(',', '.'))} />}
      <HrFormInputRow label={'Đơn giá (' + quote.currency + ')'} value={price} keyboardType="decimal-pad" onChangeText={v => setPrice(v.replace(',', '.'))} />
      <HrFormInputRow label="Ghi chú" multiline maxLength={500} value={note} onChangeText={setNote} />
    </> : catalog ? <ProductPicker catalog={catalog} rows={rows} setRows={setRows} customer={customer}
      currency={quote.currency} exclude={quote.lines.map(l => l.catalogItemId)} /> : !error && <ActivityIndicator />}
    {!!error && <Text style={styles.error}>{error}</Text>}
  </FullScreenFormModal>;
}
