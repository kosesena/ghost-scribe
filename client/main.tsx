import { createRoot } from "react-dom/client";
import { App } from "./App";

const root = createRoot(document.getElementById("root")!);

if (import.meta.env.VITE_STATIC_DEMO === "1") {
  // Static hosted demo (Req 15.1): the data of data/ is loaded only in this build.
  void import("./staticDemo").then(({ createStaticFetch, staticDemoData }) => {
    const data = staticDemoData();
    root.render(<App staticDemo={{ data, api: createStaticFetch(data) }} />);
  });
} else {
  root.render(<App />);
}
