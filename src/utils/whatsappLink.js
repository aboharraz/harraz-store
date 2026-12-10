import { appConfig } from "../config/app.config.js";
export function whatsappLink(message) {
  return `https://wa.me/${appConfig.whatsappNumber}?text=${encodeURIComponent(message)}`;
}
