import { Ask } from "@/components/Ask";
import { library } from "@/lib/guides";

export default function NotFound() {
  return <div className="sign"><div><h1>There is no guide here yet</h1><p style={{ marginTop: 14 }}>Live guides are kept for 45 days. Type the app's name and an agent will research it now.</p><Ask known={library.map((g) => g.slug)} /></div></div>;
}
