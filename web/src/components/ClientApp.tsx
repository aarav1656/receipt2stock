"use client";
import dynamic from "next/dynamic";

// the Base Account SDK is a browser wallet: keep it out of the server bundle
export const ClientApp = dynamic(
  () => Promise.all([import("./Providers"), import("./App")]).then(([{ Providers }, { App }]) => () => (
    <Providers>
      <App />
    </Providers>
  )),
  { ssr: false },
);
