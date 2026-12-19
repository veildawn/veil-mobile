import { BottomSheet, Group, Host, RNHostView } from '@expo/ui/swift-ui';
import { interactiveDismissDisabled, presentationDetents, presentationDragIndicator } from '@expo/ui/swift-ui/modifiers';
import { useRef, useState, type ReactNode } from 'react';
import { Modal, ScrollView, useWindowDimensions, View } from 'react-native';

// A SwiftUI sheet is a separate scroll hierarchy just like a native Modal.
// RN exposes the virtual list boundary on Modal but omits it from the types.
const ListBoundary = (Modal as typeof Modal & { Context: React.ComponentType<{ children: ReactNode }> }).Context;

export function SwiftSheet({ children, close, expandable, large, busy }: {
  children: (dismiss: (action: () => void) => void) => ReactNode;
  close: () => void; expandable?: boolean; large?: boolean; busy?: boolean;
}) {
  const { height } = useWindowDimensions();
  const [visible, setVisible] = useState(true);
  const pending = useRef<() => void>(null);

  // Presenting another sheet, a confirmation or the keyboard needs to wait
  // until UIKit has finished dismissing the current sheet.
  function dismiss(action: () => void) {
    if (busy || pending.current) return;
    pending.current = action;
    setVisible(false);
  }

  return <Host style={{ position: 'absolute' }} pointerEvents="none">
    <BottomSheet isPresented={visible} fitToContents={!expandable} onIsPresentedChange={setVisible}
      onDismiss={() => (pending.current ?? close)()}>
      <Group modifiers={[
        presentationDragIndicator('visible'), interactiveDismissDisabled(!!busy),
        ...(expandable ? [presentationDetents(large ? ['large'] : ['medium', 'large'])] : []),
      ]}>
        <RNHostView matchContents={{ vertical: !expandable }}>
          <View style={[{ paddingTop: 15, paddingHorizontal: 12, paddingBottom: 8 },
            expandable ? { height: '100%' } : { maxHeight: height * 0.82 }]}
            accessibilityViewIsModal onAccessibilityEscape={() => dismiss(close)}>
            <ListBoundary>
              <ScrollView.Context.Provider value={null}>{children(dismiss)}</ScrollView.Context.Provider>
            </ListBoundary>
          </View>
        </RNHostView>
      </Group>
    </BottomSheet>
  </Host>;
}
