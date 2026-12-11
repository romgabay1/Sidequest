import { useEffect, useState } from "react";
import { Creator } from "./pages/Creator";
import { QuestView } from "./pages/QuestView";
import { Legal } from "./pages/Legal";
import { MyDay } from "./pages/MyDay";
import { LangProvider } from "./i18n";
import { AuthProvider } from "./lib/auth";

function readRoute() {
  const params = new URLSearchParams(location.search);
  const id = params.get("q");
  const code = location.hash.startsWith("#quest=") ? location.hash.slice(7) : null;
  const page = params.get("page");
  return { id, code, page };
}

function Routes() {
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

  if (route.page === "legal") return <Legal />;
  if (route.page === "day") return <MyDay />;
  if (route.id || route.code) return <QuestView key={route.id ?? route.code} id={route.id} code={route.code} />;
  return <Creator />;
}

export default function App() {
  return (
    <LangProvider>
      <AuthProvider>
        <Routes />
      </AuthProvider>
    </LangProvider>
  );
}
