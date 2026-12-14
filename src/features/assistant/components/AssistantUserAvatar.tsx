import { useState } from 'react';
import { Image, Text, type ImageStyle, type StyleProp, type TextStyle } from 'react-native';

export function AssistantUserAvatar({ photoURL, initial, imageStyle, textStyle }: {
  photoURL?: string;
  initial: string;
  imageStyle: StyleProp<ImageStyle>;
  textStyle: StyleProp<TextStyle>;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const photo = photoURL?.trim() || '';
  const origin = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
  const uri = photo.startsWith('//') ? `https:${photo}`
    : photo.startsWith('/') ? `${origin}${photo}` : photo;
  const validUri = /^(https?:\/\/|data:image\/|file:\/\/|content:\/\/)/i.test(uri);
  return (
    <>
      <Text style={textStyle}>{initial.trim() || 'U'}</Text>
      {validUri && failedUri !== uri ? (
        <Image
          key={uri}
          source={{ uri }}
          resizeMode="cover"
          style={[imageStyle, { position: 'absolute', top: 0, left: 0 }]}
          onError={() => setFailedUri(uri)}
        />
      ) : null}
    </>
  );
}
