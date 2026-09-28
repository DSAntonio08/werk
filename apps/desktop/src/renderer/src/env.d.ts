import type { RokuApi } from "../../shared/api";

declare global {
  interface Window {
    roku: RokuApi;
  }
}
