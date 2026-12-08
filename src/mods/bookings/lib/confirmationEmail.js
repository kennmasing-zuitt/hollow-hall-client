// The line about the confirmation email, from `booking.confirmationEmail`
// ({ status: "sent" | "queued" | "failed", sentAt, toEmail }). "We have emailed" is said only
// when the server says the provider accepted the mail (sent). With no field there is no claim
// at all: the v1.3.0 server does not send it yet, so the line stays hidden. A failed email never
// changes the booking: it is still confirmed.
// TODO(EBS-91): Kenneth confirms the queued and failed wording.
export function confirmationEmailLine(booking) {
    const email = booking?.confirmationEmail;
    switch (email?.status) {
        case "sent":
            return email.toEmail
                ? `We have emailed your confirmation to ${email.toEmail}`
                : "We have emailed your confirmation.";
        case "queued":
            return "Your confirmation email is on its way.";
        case "failed":
            return "We could not send your confirmation email. Your booking is confirmed.";
        default:
            return "";
    }
}
