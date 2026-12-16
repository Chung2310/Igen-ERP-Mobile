import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FileText, X } from 'lucide-react-native';
import { colors } from '@/theme/colors';

export type ComposerAttachmentItem = {
  uri: string;
  name?: string;
  mimeType?: string | null;
  forceImage?: boolean;
};

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif)$/i;

export function isImageAttachment(item: ComposerAttachmentItem): boolean {
  if (item.forceImage) return true;
  if (item.mimeType && item.mimeType.toLowerCase().startsWith('image/')) return true;
  if (item.name && IMAGE_EXT_RE.test(item.name.trim())) return true;
  if (item.uri && IMAGE_EXT_RE.test(item.uri.split('?')[0])) return true;
  return false;
}

type Props = {
  items: ComposerAttachmentItem[];
  onRemove: (index: number) => void;
  onPressItem?: (index: number) => void;
};

export function ComposerAttachmentPreview({ items, onRemove, onPressItem }: Props) {
  if (!items.length) return null;

  return (
    <ScrollView
      horizontal
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
    >
      {items.map((item, index) => {
        const isImg = isImageAttachment(item);
        const key = `${item.uri}-${index}`;

        if (isImg) {
          return (
            <View key={key} style={styles.imagePillWrap}>
              <Pressable
                accessibilityRole={onPressItem ? 'button' : undefined}
                accessibilityLabel={item.name ? `Ảnh tham chiếu ${item.name}` : 'Ảnh tham chiếu'}
                disabled={!onPressItem}
                onPress={() => onPressItem?.(index)}
                style={styles.imagePillPressable}
              >
                <Image source={{ uri: item.uri }} style={styles.imageThumb} resizeMode="cover" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.name ? `Bỏ ảnh ${item.name}` : 'Bỏ ảnh'}
                hitSlop={6}
                onPress={() => onRemove(index)}
                style={({ pressed }) => [styles.imageCloseBtn, pressed && styles.pressed]}
              >
                <X size={13} strokeWidth={2.3} color="#0F172A" />
              </Pressable>
            </View>
          );
        }

        const displayName = item.name?.trim() || 'Tệp đính kèm';
        return (
          <View key={key} style={styles.fileCard}>
            <View style={styles.fileIconWrap}>
              <FileText size={16} strokeWidth={1.9} color={colors.primary} />
            </View>
            <Text numberOfLines={1} style={styles.fileName}>
              {displayName}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Bỏ tệp ${displayName}`}
              hitSlop={6}
              onPress={() => onRemove(index)}
              style={({ pressed }) => [styles.fileCloseBtn, pressed && styles.pressed]}
            >
              <X size={13} strokeWidth={2.2} color="#475569" />
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
  },
  content: {
    gap: 8,
    paddingBottom: 4,
  },
  imagePillWrap: {
    width: 112,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    position: 'relative',
  },
  imagePillPressable: {
    width: '100%',
    height: '100%',
  },
  imageThumb: {
    width: '100%',
    height: '100%',
  },
  imageCloseBtn: {
    position: 'absolute',
    top: 6,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  fileCard: {
    height: 44,
    maxWidth: 210,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingLeft: 8,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fileIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileName: {
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '400',
    color: colors.ink,
  },
  fileCloseBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});
