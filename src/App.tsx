import { useEffect, useState } from "react";
import { Creator } from "./pages/Creator";
import { QuestView } from "./pages/QuestView";

function readRoute() {
  const id = new URLSearchParams(location.search).get("q");
  const code = location.hash.startsWith("#quest=") ? location.hash.slice(7) : null;
  return { id, code };
}

export default function App() {
  const [route, setRoute] = useState(readRoute);

  useEffect(() => {
    const sync = () => setRoute(readRoute());
    addEventListener("hashchange", sync);
    addEventListener("popstate", sync);
    return () => {
      removeEventListener("hashchange", sync);
      removeEventListener("popstate", sync);
    };
  }, []);

  if (route.id || route.code) return <QuestView key={route.id ?? route.code} id={route.id} code={route.code} />;
  return <Creator />;
}
