import { useMicrophoneSelection } from "@/hooks/useMicrophoneSelection";
import { createContext, type ReactNode, useContext } from "react";

type MicrophoneSelectionContextValue = ReturnType<
  typeof useMicrophoneSelection
>;

const MicrophoneSelectionContext = createContext<
  MicrophoneSelectionContextValue | undefined
>(undefined);

export function MicrophoneSelectionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const microphoneSelection = useMicrophoneSelection();

  return (
    <MicrophoneSelectionContext.Provider value={microphoneSelection}>
      {children}
    </MicrophoneSelectionContext.Provider>
  );
}

export function useMicrophoneSelectionContext(): MicrophoneSelectionContextValue {
  const context = useContext(MicrophoneSelectionContext);

  if (context === undefined) {
    throw new Error(
      "useMicrophoneSelectionContext must be used within a MicrophoneSelectionProvider",
    );
  }

  return context;
}
