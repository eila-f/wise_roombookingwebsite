"use client";

import { useMemo, useState } from "react";

import { AdminCatalogueManager } from "@/components/admin-catalogue-manager";
import { formatAvEstimate } from "@/lib/booking-rules";
import { BOOKING_STATUSES, bookingStatusLabel, isResolvedForCoordinator, matchesRequestFilter, requestPriority, type RequestFilter } from "@/lib/request-workflow";
import type { BookingStatus, Room, RoomTag } from "@/lib/types";

type RoomSummary = { code: string; display_name: string; building: string };
type AdminRequest = {
  id: string;
  reference: string;
  email: string;
  requester_name: string | null;
  team: string;
  purpose: string;
  event_date: string;
  start_time: string;
  end_time: string;
  attendees: number;
  requires_av: boolean;
  av_details: string | null;
  av_estimate_cents: number | null;
  is_urgent: boolean;
  urgency_reasons: string[];
  status: BookingStatus;
  primary_room_code: string | null;
  primary_custom_room: string | null;
  created_at: string;
  primary_room?: RoomSummary | null;
  booking_request_alternatives?: Array<{
    preference_rank: number;
    room_code: string | null;
    custom_room: string | null;
    room?: RoomSummary | null;
  }>;
};

const statuses = BOOKING_STATUSES;
const requestFilters: Array<{ value: RequestFilter; label: string }> = [
  { value: "all", label: "All requests" },
  { value: "in_progress", label: "In progress" },
  { value: "new", label: "Not started" },
  { value: "submitted", label: "Submitted" },
  { value: "booked", label: "Booked" },
  { value: "needs_alternatives", label: "Needs alternatives" },
  { value: "declined", label: "Declined" },
];

function isDisplayedUrgent(request: AdminRequest): boolean {
  return request.is_urgent && !isResolvedForCoordinator(request.status);
}

function statusLabel(status: BookingStatus): string {
  return bookingStatusLabel(status);
}

function roomLabel(room?: RoomSummary | null, customRoom?: string | null): string {
  if (room) {
    return `${room.display_name} · ${room.building}`;
  }
  return customRoom ?? "Not specified";
}

export function AdminDashboard({ initialRequests, initialRooms, initialTags }: { initialRequests: AdminRequest[]; initialRooms: Room[]; initialTags: RoomTag[] }) {
  const [requests, setRequests] = useState(() => initialRequests.map((request) => (
    isResolvedForCoordinator(request.status) ? { ...request, is_urgent: false } : request
  )));
  const [section, setSection] = useState<"requests" | "catalogue">("requests");
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [requestFilter, setRequestFilter] = useState<RequestFilter>("all");
  const [message, setMessage] = useState("");

  const displayedRequests = useMemo(
    () => requests
      .filter((request) => matchesRequestFilter(request.status, requestFilter))
      .filter((request) => !urgentOnly || isDisplayedUrgent(request))
      .sort((first, second) => {
        const priorityDifference = requestPriority(first.status) - requestPriority(second.status);
        if (priorityDifference) {
          return priorityDifference;
        }
        const urgencyDifference = Number(isDisplayedUrgent(second)) - Number(isDisplayedUrgent(first));
        return urgencyDifference || second.created_at.localeCompare(first.created_at);
      }),
    [requestFilter, requests, urgentOnly],
  );

  async function changeStatus(id: string, status: BookingStatus) {
    setMessage("");
    const response = await fetch("/api/admin/requests", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status }) });
    const payload = (await response.json()) as { request?: AdminRequest; error?: string };
    if (!response.ok || !payload.request) {
      setMessage(payload.error ?? "Unable to update request status.");
      return;
    }
    setRequests((current) => current.map((request) => (request.id === id ? { ...request, ...payload.request } : request)));
    setMessage("Status updated.");
  }

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div>
          <p className="eyebrow">WISE coordinator workspace</p>
          <h1>Room requests and catalogue</h1>
        </div>
        <button className="button-secondary" type="button" onClick={() => fetch("/api/admin/session", { method: "DELETE" }).then(() => window.location.reload())}>Sign out</button>
      </header>

      <nav className="admin-tabs" aria-label="Dashboard sections">
        <button type="button" className={section === "requests" ? "is-active" : ""} onClick={() => setSection("requests")}>Requests <span>{requests.filter(isDisplayedUrgent).length} urgent</span></button>
        <button type="button" className={section === "catalogue" ? "is-active" : ""} onClick={() => setSection("catalogue")}>Room photos & tags</button>
      </nav>

      {section === "requests" && message && <p className="admin-message" role="status">{message}</p>}

      {section === "requests" && <div className="request-filter-bar">
        <label>
          Show requests
          <select value={requestFilter} onChange={(event) => setRequestFilter(event.target.value as RequestFilter)}>
            {requestFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
          </select>
        </label>
        <p>In-progress requests are shown first and outlined in purple.</p>
      </div>}

      {section === "requests" && <section>
        <div className="dashboard-toolbar">
          <h2>Requests</h2>
          <label className="check-row"><input type="checkbox" checked={urgentOnly} onChange={(event) => setUrgentOnly(event.target.checked)} /> Show urgent only</label>
        </div>
        <div className="request-list">
          {displayedRequests.map((request) => {
            const alternatives = [...(request.booking_request_alternatives ?? [])].sort((first, second) => first.preference_rank - second.preference_rank);
            return (
              <article className={`request-card ${request.is_urgent ? "request-card--urgent" : ""}`} key={request.id}>
                <div className="request-card__top">
                  <div>
                    <span className="reference">{request.reference}</span>
                    <h3>{request.purpose}</h3>
                    <p>{request.team} · {request.event_date} · {request.start_time.slice(0, 5)}-{request.end_time.slice(0, 5)} · {request.attendees} attendees</p>
                  </div>
                  {request.is_urgent && <span className="urgent-badge">Urgent</span>}
                </div>
                {request.is_urgent && <ul className="urgency-list">{request.urgency_reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
                <div className="request-details">
                  <p><strong>Requester:</strong> {request.requester_name ?? "Name removed"} · <a href={`mailto:${request.email}`}>{request.email}</a></p>
                  <p><strong>Primary:</strong> {roomLabel(request.primary_room, request.primary_custom_room)}</p>
                  {alternatives.length ? <p><strong>Alternatives:</strong> {alternatives.map((alternative) => roomLabel(alternative.room, alternative.custom_room)).join(" → ")}</p> : null}
                  {request.requires_av && <p><strong>AV:</strong> {request.av_details || "Required; no extra details provided."}{request.av_estimate_cents !== null ? ` Estimate: ${formatAvEstimate(request.av_estimate_cents)}.` : ""}</p>}
                </div>
                <label>
                  Request status
                  <select value={request.status} onChange={(event) => changeStatus(request.id, event.target.value as BookingStatus)}>
                    {statuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
                  </select>
                </label>
              </article>
            );
          })}
        </div>
        {!displayedRequests.length && <p className="empty-state">No matching requests.</p>}
      </section>}

      {section === "catalogue" && <AdminCatalogueManager initialRooms={initialRooms} initialTags={initialTags} />}
    </main>
  );
}
