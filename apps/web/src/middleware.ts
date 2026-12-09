import type { StartMiddleware } from "@solidjs/vite-plugin";
import { handleInquiryRequest } from "./server/inquiry";

const middleware: StartMiddleware = async (event, next) => {
  const url = new URL(event.request.url);

  if (url.pathname === "/api/inquiry") {
    return handleInquiryRequest(event.request);
  }

  return next();
};

export default middleware;
