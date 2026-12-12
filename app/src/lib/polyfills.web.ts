// react-native-web's Alert.alert does nothing, which would silently break the confirm dialogs (log out, remove item, block user).
// Map it to the browser's alert / confirm. The confirm's OK runs the first non-cancel button.
import { Alert, type AlertButton } from 'react-native';

Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
  const text = [title, message].filter(Boolean).join('\n\n');
  const cancel = buttons?.find((b) => b.style === 'cancel');
  const action = buttons?.find((b) => b.style !== 'cancel');
  if (!buttons || buttons.length < 2) {
    window.alert(text);
    buttons?.[0]?.onPress?.();
    return;
  }
  if (window.confirm(text)) action?.onPress?.();
  else cancel?.onPress?.();
};
