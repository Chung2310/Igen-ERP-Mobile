import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { ArrowUpRight, History, Search, Sparkles, Star } from 'lucide-react-native';
import { useAuth } from '@/core/auth/AuthProvider';
import { colors } from '@/theme/colors';
import { studioSamples, studioTools, type StudioTool } from './studioCatalog';

const groups = ['Hình ảnh', 'Video', 'Âm thanh', 'Nội dung'] as const;
const categories = ['Tất cả', 'Yêu thích', ...groups] as const;
type Category = typeof categories[number];

type Props = {
  open: (id: StudioTool['id'], sample?: typeof studioSamples[number]) => void;
  history: () => void;
};

export function StudioHome(props: Props) {
  const { user } = useAuth();
  const owner = String(user?.id || user?._id || '') + '@' + String(user?.companyCode || '');
  const key = 'studio.favorites.' + Array.from(owner, c => c.codePointAt(0)!.toString(16)).join('-');
  return <Catalog key={key} storageKey={key} {...props} />;
}

function Catalog({ open, history, storageKey }: Props & { storageKey: string }) {
  const { width } = useWindowDimensions();
  const [category, setCategory] = useState<Category>('Tất cả');
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const raw = Platform.OS === 'web' ? localStorage.getItem(storageKey) : await SecureStore.getItemAsync(storageKey);
        const saved = JSON.parse(raw ?? '[]');
        if (active && Array.isArray(saved)) setFavorites(saved.filter(id => typeof id === 'string'));
      } finally { if (active) setReady(true); }
    }
    void load().catch(() => {});
    return () => { active = false; };
  }, [storageKey]);
  useEffect(() => {
    if (!ready) return;
    const raw = JSON.stringify(favorites);
    async function save() {
      if (Platform.OS === 'web') localStorage.setItem(storageKey, raw);
      else await SecureStore.setItemAsync(storageKey, raw);
    }
    void save().catch(() => {});
  }, [ready, favorites, storageKey]);

  const search = query.trim().toLocaleLowerCase('vi');
  const matches = studioTools.filter(tool => (tool.title + ' ' + tool.description).toLocaleLowerCase('vi').includes(search));
  const sections = (category === 'Tất cả' ? ['Yêu thích', ...groups] : [category]).map(label => ({
    label, items: matches.filter(t => label === 'Yêu thích' ? favorites.includes(t.id) : label === t.category),
  })).filter(section => section.items.length);

  return <ScrollView style={styles.page} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
    <View style={styles.headingRow}>
      <View accessibilityRole="header" style={{ flex: 1 }}>
        <Text style={styles.heading}>Chào mừng đến với</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Text style={[styles.heading, styles.brand]}>iGen AI Studio</Text><Sparkles size={23} color="#7652d8" /></View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Lịch sử Studio" onPress={history} style={styles.icon}><History size={20} color={colors.ink} /></Pressable>
    </View>
    <View style={styles.search}><Search size={18} color={colors.muted} /><TextInput accessibilityLabel="Tìm công cụ AI Studio" value={query} onChangeText={setQuery} placeholder="Tìm kiếm công cụ" placeholderTextColor={colors.muted} style={styles.input} /></View>
    <View style={styles.filters}>{categories.map(item =>
      <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: category === item }} onPress={() => setCategory(item)} style={[styles.filter, category === item && styles.active]}>
        <Text style={[styles.filterLabel, category === item && styles.activeText]}>{item}</Text>
      </Pressable>)}</View>
    {sections.map(({ label, items }) => <View key={label} style={styles.section}><Text accessibilityRole="header" style={styles.title}>{label}</Text>
      <View style={styles.grid}>{items.map(tool => {
        const favorite = favorites.includes(tool.id);
        return <View key={tool.id} style={[styles.card, width >= 820 && styles.twoColumns]}>
          <Pressable accessibilityRole="button" accessibilityLabel={tool.title} onPress={() => open(tool.id)} style={styles.cardMain}>
            <Image source={tool.image} resizeMode="cover" style={[styles.art, width < 360 && { width: 76, height: 84 }]} />
            <View style={styles.copy}><Text style={styles.toolTitle}>{tool.title}</Text><Text style={styles.description}>{tool.description}</Text>
              <View style={styles.link}><Text style={styles.linkText}>Khám phá</Text><ArrowUpRight size={13} color={colors.muted} /></View>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={(favorite ? 'Bỏ yêu thích ' : 'Yêu thích ') + tool.title} accessibilityState={{ selected: favorite }} disabled={!ready}
            onPress={() => setFavorites(prev => prev.includes(tool.id) ? prev.filter(id => id !== tool.id) : [...prev, tool.id])} style={styles.star}>
            <Star size={16} color={favorite ? '#ad720c' : '#778391'} fill={favorite ? '#f4bd50' : 'transparent'} />
          </Pressable>
        </View>;
      })}</View>
    </View>)}
    {!sections.length && <Text style={styles.description}>{!search && category === 'Yêu thích' ? 'Chạm vào ngôi sao trên thẻ để lưu công cụ yêu thích.' : 'Không tìm thấy công cụ phù hợp.'}</Text>}
    {!search && (category === 'Tất cả' || category === 'Nội dung') && <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>Thư viện phong cách hình ảnh</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.samples}>{studioSamples.map(sample =>
        <Pressable key={sample.label} accessibilityRole="button" onPress={() => open('image', sample)} style={styles.sample}>
          <Image source={sample.image} style={styles.sampleArt} /><Text style={styles.toolTitle}>{sample.label}</Text>
        </Pressable>)}</ScrollView>
    </View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fff' },
  body: { paddingHorizontal: 16, paddingTop: 22, paddingBottom: 32, gap: 14, width: '100%', maxWidth: 1150, alignSelf: 'center' },
  headingRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 4 },
  heading: { fontWeight: '800', fontSize: 30, lineHeight: 36, color: colors.ink, letterSpacing: -1 },
  brand: { color: '#6351cd' }, icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 9, borderWidth: 1, borderColor: '#cfd5df', paddingHorizontal: 12 },
  input: { flex: 1, minHeight: 42, color: colors.ink, fontSize: 14 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 }, filter: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 8 },
  filterLabel: { color: colors.muted, fontSize: 13 }, active: { backgroundColor: '#eeedff' }, activeText: { color: '#5144a7', fontWeight: '600' },
  section: { gap: 10, marginTop: 8 }, title: { fontSize: 19, fontWeight: '700', color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, twoColumns: { width: '49%' },
  card: { width: '100%', backgroundColor: '#fff', borderRadius: 13, borderWidth: 1, borderColor: '#dde0e9' },
  cardMain: { flexDirection: 'row', alignItems: 'center', padding: 9, paddingRight: 36, gap: 12 },
  art: { width: 96, height: 96, borderRadius: 9 }, copy: { flex: 1, gap: 4 },
  toolTitle: { fontSize: 15, fontWeight: '700', color: colors.ink }, description: { fontSize: 13, lineHeight: 19, color: colors.muted },
  link: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 }, linkText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  star: { position: 'absolute', top: 1, right: 1, width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  samples: { gap: 10 }, sample: { width: 140, gap: 6 }, sampleArt: { width: 140, height: 110, borderRadius: 9 },
});
