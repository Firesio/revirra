import type { ReactElement } from "react";
import type { MetaFunction } from "react-router";

export const handle = { isStatic: true };
export const meta: MetaFunction = () => [{ title: "Page not found · Revirra" }, { name: "robots", content: "noindex" }];

export default function NotFound(): ReactElement {
  return (
    <main>
      <h1>Page not found</h1>
      <p>
        <a href="/">Back to the start</a>
      </p>
    </main>
  );
}
