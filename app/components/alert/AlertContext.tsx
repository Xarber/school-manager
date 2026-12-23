import React, { createContext, useContext, useMemo, useRef } from "react";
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

const AlertContext = createContext<AlertContextType | null>(null);

export const useAlert = () => {
  const ctx = useContext(AlertContext);
  if (!ctx) throw new Error("useAlert must be used inside AlertProvider");
  return ctx;
};

export const AlertProvider = ({ children }: { children: React.ReactNode }) => {
  const alertRef = useRef<AlertContextType>(null);
  const api = useMemo<AlertContextType>(() => ({
    show: props => alertRef.current?.show(props),
    hide: () => alertRef.current?.hide(),
  }), []);

  return (
    <AlertContext.Provider value={api}>
      {children}

      <AlertElement ref={alertRef} />
    </AlertContext.Provider>
  );
};