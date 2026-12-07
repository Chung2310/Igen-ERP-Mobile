import { useState } from 'react';
import { Alert, Button, Text, TextInput, View } from 'react-native';
import type { AssistantReply, AssistantTurnInput, AssistantValue } from '../types';

function field(label: string, text: string, change: (value: string) => void, hint?: string) {
  return <View style={{ gap: 4 }}><Text>{label}</Text><TextInput accessibilityLabel={label} multiline value={text}
    onChangeText={change} placeholder={hint} style={{ borderColor: '#adb9c7', borderWidth: 1, padding: 8, borderRadius: 6 }} /></View>;
}

type Submission = Pick<AssistantTurnInput, 'formValues' | 'acceptanceLines' | 'trainingContent' | 'workflowSelection'>;
export function ErpTurnForms({ reply, selected, submit }: {
  reply: AssistantReply; selected: Record<string, string[]>; submit: (input: Submission, label: string) => void;
}) {
  const { inputForm, workflowSelection, quotationAcceptanceForm: acceptance, trainingContentForm: training } = reply;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries((inputForm?.fields ?? []).map(f => [f.key, String(f.value ?? '')])));
  const [quantities, setQuantities] = useState(() => acceptance?.lines.map(l => String(l.acceptedQuantity ?? '')) ?? []);
  const [details, setDetails] = useState(() => acceptance?.lines.map(l => l.acceptedDetails ?? '') ?? []);
  const [lessons, setLessons] = useState(training?.lessons ?? []);
  const [quizzes, setQuizzes] = useState(training?.quizzes ?? []);

  function submitFields() {
    if (!inputForm) return;
    const parsed: Record<string, AssistantValue> = {};
    for (const f of inputForm.fields) {
      const value = values[f.key]?.trim();
      if (!value && !f.required) continue;
      if (!value || (f.error && value === String(f.value ?? ''))) return Alert.alert(f.label, f.error || 'Vui lòng nhập thông tin.');
      if (f.type === 'number') {
        const n = Number(value);
        if (!Number.isFinite(n) || (f.integer && !Number.isInteger(n)) || (f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max))
          return Alert.alert(f.label, 'Giá trị số không hợp lệ.');
        parsed[f.key] = n;
      } else if (f.type === 'boolean') parsed[f.key] = value === 'true';
      else if (f.type === 'datetime' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) parsed[f.key] = value + ':00+07:00';
      else parsed[f.key] = value;
    }
    const groups = reply.referenceSelections ?? [];
    const missing = groups.find(g => g.required && !selected[g.key]?.length);
    if (missing) return Alert.alert('Thiếu lựa chọn', missing.label);
    const referenceSelections = Object.fromEntries(Object.entries(selected).filter(([, ids]) => ids.length));
    const skipReferenceKeys = groups.filter(g => !g.required && !selected[g.key]?.length).map(g => g.key);
    submit({ formValues: { id: inputForm.id, values: parsed, referenceSelections, skipReferenceKeys } }, 'Gửi thông tin bổ sung');
  }

  if (workflowSelection) return <View>{workflowSelection.options.map(o => <Button key={o.value} title={o.label}
    onPress={() => submit({ workflowSelection: { id: workflowSelection.id, value: o.value } }, o.label)} />)}</View>;
  if (inputForm) return <View style={{ gap: 10 }}>{inputForm.fields.map(f => <View key={f.key}>
    {f.type === 'boolean' ? <><Text>{f.label}</Text><View style={{ flexDirection: 'row' }}>{['true', 'false'].map(v => <Button key={v}
      title={v === 'true' ? 'Có' : 'Không'} color={values[f.key] === v ? '#205db0' : '#52606d'} onPress={() => setValues(prev => ({ ...prev, [f.key]: v }))} />)}</View></>
      : field(f.label + (f.required ? ' *' : ''), values[f.key] ?? '', v => setValues(prev => ({ ...prev, [f.key]: v })), f.type === 'date' ? 'YYYY-MM-DD' : f.type === 'datetime' ? 'YYYY-MM-DDTHH:mm' : undefined)}
    {!!f.error && <Text>{f.error}</Text>}
  </View>)}<Button title="Gửi thông tin bổ sung" onPress={submitFields} /></View>;

  if (acceptance) return <View style={{ gap: 10 }}><Text>Nghiệm thu {acceptance.contractNumber}</Text>
    {acceptance.lines.map((l, i) => <View key={l.lineIndex}>
      {field(l.name + ' (tối đa ' + l.contractQuantity + ' ' + l.unit + ')', quantities[i], v => setQuantities(prev => prev.map((old, j) => j === i ? v : old)))}
      {field('Chi tiết nghiệm thu', details[i], v => setDetails(prev => prev.map((old, j) => j === i ? v : old)))}
    </View>)}
    <Button title="Gửi khối lượng nghiệm thu" onPress={() => {
      const lines = acceptance.lines.map((l, i) => ({ lineIndex: l.lineIndex, acceptedQuantity: Number(quantities[i]), acceptedDetails: details[i].trim() }));
      if (lines.some((l, i) => !quantities[i].trim() || !Number.isFinite(l.acceptedQuantity) || l.acceptedQuantity < 0 || l.acceptedQuantity > acceptance.lines[i].contractQuantity) || !lines.some(l => l.acceptedQuantity > 0))
        return Alert.alert('Kiểm tra khối lượng từng dòng và nhập ít nhất một dòng lớn hơn 0.');
      submit({ acceptanceLines: { lines } }, 'Gửi khối lượng nghiệm thu');
    }} />
  </View>;

  if (training) return <View style={{ gap: 10 }}>
    {lessons.map((lesson, i) => {
      const update = (patch: Partial<typeof lesson>) => setLessons(prev => prev.map((old, j) => j === i ? { ...old, ...patch } : old));
      return <View key={i} style={{ gap: 5 }}>
        {field('Tên bài giảng', lesson.title, title => update({ title }))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{(['text', 'youtube', 'video', 'document', 'other'] as const).map((type, j) =>
          <Button key={type} color={lesson.type === type ? '#205db0' : '#52606d'} title={['Văn bản', 'YouTube', 'Video', 'Tài liệu', 'Khác'][j]} onPress={() => update({ type })} />)}</View>
        {field('Nội dung', lesson.content ?? '', content => update({ content }))}
        {field('Đường dẫn', lesson.url ?? '', url => update({ url }))}
        <Button title="Bỏ bài giảng" onPress={() => setLessons(prev => prev.filter((_, j) => i !== j))} />
      </View>;
    })}
    <Button title="Thêm bài giảng" disabled={lessons.length >= 50} onPress={() => setLessons(prev => [...prev, { title: '', type: 'text' }])} />
    {quizzes.map((quiz, i) => {
      const update = (patch: Partial<typeof quiz>) => setQuizzes(prev => prev.map((old, j) => j === i ? { ...old, ...patch } : old));
      return <View key={i} style={{ gap: 5 }}>
        {field('Câu hỏi', quiz.question, question => update({ question }))}
        {field('Phương án, mỗi dòng một đáp án', quiz.options.join('\n'), value => update({ options: value.split('\n') }))}
        <Text>Đáp án đúng</Text><View style={{ flexDirection: 'row' }}>{quiz.options.slice(0, 6).map((_, j) => <Button key={j} title={String(j + 1)}
          color={quiz.correctOptionIndex === j ? '#205db0' : '#52606d'} onPress={() => update({ correctOptionIndex: j })} />)}</View>
        <Button title="Bỏ câu hỏi" onPress={() => setQuizzes(prev => prev.filter((_, j) => i !== j))} />
      </View>;
    })}
    <Button title="Thêm câu hỏi" disabled={quizzes.length >= 50} onPress={() => setQuizzes(prev => [...prev, { question: '', options: ['', ''], correctOptionIndex: -1 }])} />
    <Button title="Gửi nội dung đào tạo" onPress={() => {
      if (lessons.some(l => !l.title.trim() || !(l.url?.trim() || l.content?.trim())) || quizzes.some(q => !q.question.trim() || q.options.length < 2 || q.options.length > 6 || q.options.some(o => !o.trim()) || q.correctOptionIndex < 0 || q.correctOptionIndex >= q.options.length))
        return Alert.alert('Kiểm tra bài giảng, các phương án và đáp án đúng.');
      submit({ trainingContent: { lessons, quizzes } }, 'Gửi nội dung đào tạo');
    }} />
  </View>;
  return null;
}
