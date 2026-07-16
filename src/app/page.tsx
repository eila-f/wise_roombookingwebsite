import { BookingForm } from "@/components/booking-form";
import { seedRooms } from "@/lib/catalog";
import { listCatalogueRooms } from "@/lib/server/repository";
import { hasSupabaseConfiguration } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let rooms = seedRooms;
  if (hasSupabaseConfiguration()) {
    try {
      rooms = await listCatalogueRooms();
    } catch (error) {
      console.error("Unable to load room photos and tags; using the bundled catalogue.", error);
    }
  }

  return (
    <main>
      <section className="hero">
        <p className="eyebrow">WISE U of T</p>
        <h1>Find a room that fits your event.</h1>
        <p>Submit a clear room request in one place. We will review availability and follow up with confirmation or alternatives.</p>
        <div className="hero__facts"><span>Capacity-aware suggestions</span><span>Photos and suitability tags</span><span>Coordinator follow-up</span></div>
      </section>
      <section className="booking-shell"><BookingForm initialRooms={rooms} /></section>
    </main>
  );
}
