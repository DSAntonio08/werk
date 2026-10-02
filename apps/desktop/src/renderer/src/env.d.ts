import type { RokuraApi } from "../../shared/api";

declare global {
  interface Window {
    rokura: RokuraApi;
  }
}
