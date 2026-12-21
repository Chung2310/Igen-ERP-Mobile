import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { EMOJI_CATEGORIES } from './chatEmojiData';

export const DEFAULT_QUICK_EMOJI = '👍';
export const CHAT_EMOJIS = new Set<string>(EMOJI_CATEGORIES.flatMap((category) => [...category.emojis]));

export function chatQuickEmojiKey(companyCode: string, userId: string, roomId: string) {
  const owner = JSON.stringify([companyCode, userId, roomId]);
  return 'chat.quickEmoji.' + Array.from(owner, (char) => char.codePointAt(0)!.toString(16)).join('-');
}

export async function loadChatQuickEmoji(key: string): Promise<string> {
  try {
    const value = Platform.OS === 'web' ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
    return value && CHAT_EMOJIS.has(value) ? value : DEFAULT_QUICK_EMOJI;
  } catch {
    return DEFAULT_QUICK_EMOJI;
  }
}

export async function saveChatQuickEmoji(key: string, emoji: string): Promise<void> {
  if (!CHAT_EMOJIS.has(emoji)) throw new Error('Cảm xúc không hợp lệ.');
  if (Platform.OS === 'web') localStorage.setItem(key, emoji);
  else await SecureStore.setItemAsync(key, emoji);
}
