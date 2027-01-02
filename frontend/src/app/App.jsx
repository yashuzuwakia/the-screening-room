import { RouterProvider } from "react-router-dom";
import AppProviders from "./providers";
import { router } from "./router";

// Mount the application router inside its shared providers.
export default function App() {
  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
