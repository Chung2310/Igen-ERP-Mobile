import { createElement, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ExternalLink } from 'lucide-react-native';
import { WebView } from 'react-native-webview';
import { colors } from '@/theme/colors';

function isImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (/^data:image\//i.test(trimmed)) return true;
  const cleanPath = trimmed.split(/[?#]/)[0] || '';
  return /\.(png|jpe?g|webp|gif|bmp|heic|svg)$/i.test(cleanPath);
}

function getEmbeddedDocumentUrl(url: string): string {
  const trimmed = url.trim();
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
  if (driveMatch?.[1]) {
    return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
  }
  const cleanPath = trimmed.split(/[?#]/)[0] || '';
  const isOfficeDoc = /\.(docx?|xlsx?|pptx?)$/i.test(cleanPath);
  const isPdf = /\.pdf$/i.test(cleanPath);
  if (isOfficeDoc || (Platform.OS === 'android' && isPdf)) {
    return `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export function InlineCvPreview({
  url,
  height = 440,
  fullScreen = false,
}: {
  url: string;
  height?: number;
  fullScreen?: boolean;
}) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const isImg = useMemo(() => isImageUrl(url), [url]);
  const embedUrl = useMemo(() => getEmbeddedDocumentUrl(url), [url]);

  if (failed) {
    return (
      <View style={[styles.fallbackBox, !fullScreen && { minHeight: 140 }]}>
        <Text style={styles.fallbackText}>Không thể hiển thị trực tiếp tệp CV này.</Text>
        <Pressable onPress={() => void Linking.openURL(url)} style={styles.fallbackBtn}>
          <ExternalLink size={13} color={colors.primary} />
          <Text style={styles.fallbackBtnText}>Mở bằng trình duyệt</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, fullScreen ? styles.containerFull : { height }]}>
      {isImg ? (
        <>
          <Image
            source={{ uri: url }}
            style={styles.media}
            resizeMode="contain"
            onLoadEnd={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              setFailed(true);
            }}
          />
          {loading ? (
            <View style={styles.loaderOverlay}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : null}
        </>
      ) : Platform.OS === 'web' ? (
        createElement('iframe', {
          src: embedUrl,
          title: 'CV ứng viên',
          style: {
            width: '100%',
            height: '100%',
            border: 'none',
            backgroundColor: '#FFFFFF',
          },
        })
      ) : (
        <WebView
          source={{ uri: embedUrl }}
          style={styles.media}
          originWhitelist={['*']}
          nestedScrollEnabled
          scalesPageToFit
          startInLoadingState
          renderLoading={() => (
            <View style={styles.loaderOverlay}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          )}
          onError={() => setFailed(true)}
          onHttpError={(event) => {
            if (event.nativeEvent.statusCode >= 400) setFailed(true);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5EAF2',
    backgroundColor: '#F8FAFC',
    overflow: 'hidden',
  },
  containerFull: {
    flex: 1,
    borderRadius: 0,
    borderWidth: 0,
  },
  media: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  loaderOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  fallbackBox: {
    width: '100%',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5EAF2',
    backgroundColor: '#F8FAFC',
    padding: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  fallbackText: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
  },
  fallbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#EAF2FF',
  },
  fallbackBtnText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '600',
  },
});
