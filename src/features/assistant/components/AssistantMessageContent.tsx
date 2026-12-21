import { memo, useMemo, type ReactNode } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { Renderer, useMarkdown, type MarkedStyles } from 'react-native-marked';
import { colors } from '@/theme/colors';

class AssistantMarkdownRenderer extends Renderer {
  link(children: string | ReactNode[], href: string, style?: TextStyle, title?: string): ReactNode {
    const canOpen = /^https?:\/\//i.test(href) || /^mailto:/i.test(href);
    return (
      <Text
        key={this.getKey()}
        selectable
        style={style}
        accessibilityRole={canOpen ? 'link' : undefined}
        accessibilityLabel={title || undefined}
        onPress={canOpen ? () => {
          void Linking.openURL(href).catch(() => Alert.alert('Không mở được liên kết', 'Vui lòng thử lại sau.'));
        } : undefined}
      >
        {children}
      </Text>
    );
  }
}

export const AssistantMessageContent = memo(function AssistantMessageContent({
  content,
  textStyle,
}: {
  content: string;
  textStyle?: StyleProp<TextStyle>;
}) {
  const renderer = useMemo(() => new AssistantMarkdownRenderer({ selectable: true }), []);
  const markdownStyles = useMemo<MarkedStyles>(() => {
    const base: TextStyle = { ...styles.text, ...StyleSheet.flatten(textStyle) };
    const heading: TextStyle = { ...base, fontWeight: '600', marginVertical: 6, paddingBottom: 0, borderBottomWidth: 0 };
    const codeText: TextStyle = { ...base, fontSize: 13, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' };
    return {
      text: base,
      strong: { ...base, fontWeight: '600' },
      em: { ...base, fontStyle: 'italic' },
      strikethrough: { ...base, textDecorationLine: 'line-through' },
      paragraph: { paddingVertical: 0, marginBottom: 8 },
      h1: { ...heading, fontSize: 19, lineHeight: 27 },
      h2: { ...heading, fontSize: 17, lineHeight: 25 },
      h3: { ...heading, fontSize: 16, lineHeight: 24 },
      h4: heading,
      h5: heading,
      h6: heading,
      link: { ...base, color: colors.primary, fontStyle: 'normal', textDecorationLine: 'underline' },
      li: base,
      list: { paddingVertical: 2 },
      blockquote: { borderLeftWidth: 3, borderLeftColor: colors.border, paddingLeft: 10, opacity: 1 },
      code: { backgroundColor: '#F1F5F9', padding: 10, borderRadius: 8 },
      codeText,
      codespan: { ...codeText, backgroundColor: '#F1F5F9', fontStyle: 'normal', fontWeight: '400' },
      table: { borderWidth: 1, borderColor: colors.border },
      tableCell: { padding: 8 },
      hr: { backgroundColor: colors.border, height: 1, marginVertical: 8 },
    };
  }, [textStyle]);
  const elements = useMarkdown(content, { renderer, styles: markdownStyles, colorScheme: 'light' });
  return <View style={styles.container}>{elements}</View>;
});

const styles = StyleSheet.create({
  container: { maxWidth: '100%', minWidth: 0 },
  text: { color: colors.ink, fontSize: 14.5, lineHeight: 22 },
});
