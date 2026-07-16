type NotificationRequest = {
  reference: string;
  email: string;
  requesterName: string;
  team: string;
  purpose: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  attendees: number;
  isUrgent: boolean;
  urgencyReasons: string[];
};

export type DeliveryResult = {
  delivered: boolean;
  error?: string;
};

export async function notifyNewRequest(request: NotificationRequest, primaryRoom: string): Promise<DeliveryResult> {
  const urgencyLabel = request.isUrgent ? "URGENT: " : "";
  const slackUrl = process.env.SLACK_WEBHOOK_URL;
  if (!slackUrl) {
    return { delivered: false, error: "SLACK_WEBHOOK_URL is not configured." };
  }
  const lines = [
    `*${urgencyLabel}New WISE room request* - ${request.reference}`,
    `${request.team}: ${request.purpose}`,
    `${request.eventDate}, ${request.startTime}-${request.endTime} - ${request.attendees} attendees`,
    `Requester: ${request.requesterName} <${request.email}>`,
    `Primary room: ${primaryRoom}`,
    ...(request.isUrgent ? request.urgencyReasons.map((reason) => `:rotating_light: ${reason}`) : []),
  ];
  try {
    const response = await fetch(slackUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: lines.join("\n") }),
    });
    if (!response.ok) {
      return { delivered: false, error: `Slack rejected the alert (${response.status}).` };
    }
    return { delivered: true };
  } catch (error) {
    return { delivered: false, error: error instanceof Error ? error.message : "Slack could not send the alert." };
  }
}
