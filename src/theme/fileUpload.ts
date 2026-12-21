import { StyleSheet } from 'react-native';

export const FILE_UPLOAD_COLOR = '#000000';

export const fileUploadStyles = StyleSheet.create({
  button: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  text: { color: FILE_UPLOAD_COLOR },
});
