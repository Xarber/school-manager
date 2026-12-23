import React, { createContext, useContext, useMemo, useRef, useState } from "react";
import { AlertElement } from "./alertElement";

interface Action {
  title: string;
  onPress?: () => void;
}

export interface AlertProps {
  title: string;
  message: string;
  dismissable?: boolean;
  children?: React.ReactNode;
  actions?: Action[];
  autodismiss?: boolean;
}

export interface AlertContextType {
  show: (props: AlertProps) => void;
  hide: () => void;
}

const AlertVisible = createContext(false);
export const useAlertVisible = () => useContext(AlertVisible);

const AlertContext = createContext<AlertContextType | null>(null);

export const useAlert = () => {
  const ctx = useContext(AlertContext);
  if (!ctx) throw new Error("useAlert must be used inside AlertProvider");
  return ctx;
};

export const AlertProvider = ({ children }: { children: React.ReactNode }) => {
  const [visible, setVisible] = useState(false);
  const alertRef = useRef<AlertContextType>(null);
  const api = useMemo<AlertContextType>(() => ({
    show: props => alertRef.current?.show(props),
    hide: () => alertRef.current?.hide(),
  }), []);

  return (
    <AlertContext.Provider value={api}>
      <AlertVisible.Provider value={visible}>{children}</AlertVisible.Provider>
      <AlertElement ref={alertRef} onVisibility={setVisible} />
    </AlertContext.Provider>
  );
};