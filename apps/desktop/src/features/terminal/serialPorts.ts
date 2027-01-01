import type { SerialPortInfo } from "../../lib/serial";

type PortList = {
  ports: SerialPortInfo[];
  preferred: string;
  request: symbol | null;
  error: string | null;
};

type PortAction =
  | { type: "refresh"; request: symbol }
  | { type: "loaded"; request: symbol; ports: SerialPortInfo[] }
  | { type: "failed"; request: symbol; message: string }
  | { type: "select"; path: string }
  | { type: "close" };

export const initialPorts: PortList = { ports: [], preferred: "", request: null, error: null };

/** A remembered choice is usable only when the latest enumeration contains it. */
export function selectedPort({ ports, preferred }: PortList): string {
  return ports.some((port) => port.path === preferred) ? preferred : "";
}

export function updatePorts(state: PortList, action: PortAction): PortList {
  switch (action.type) {
    case "close":
      return { ...initialPorts, preferred: state.preferred };
    case "refresh":
      return { ...initialPorts, preferred: state.preferred, request: action.request };
    case "loaded":
      if (action.request !== state.request) return state;
      return {
        ...initialPorts,
        ports: action.ports,
        // Default once. If a device disappears, never silently switch devices.
        preferred: state.preferred || action.ports[0]?.path || "",
      };
    case "failed":
      if (action.request !== state.request) return state;
      return { ...initialPorts, preferred: state.preferred, error: action.message };
    case "select":
      return state.ports.some((port) => port.path === action.path)
        ? { ...state, preferred: action.path }
        : state;
  }
}
