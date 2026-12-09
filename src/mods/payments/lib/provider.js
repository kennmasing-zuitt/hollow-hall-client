// The local stand-in for the provider's hosted card fields. It is used only where the provider
// has no card form of its own: mock mode and the server's `fake` provider (local verify, which
// charges nobody). With Stripe the card is typed into Stripe.js Elements instead
// (components/StripeCardFields.vue) and this file is never used. Nothing here logs or stores the
// details.
//
// Test cards: 4242 4242 4242 4242 succeeds, 4000 0000 0000 0002 is declined,
// 4000 0000 0000 9995 has no funds, 4000 0000 0000 0259 stays processing (pending).

// For the demo link: a token that makes the mock server fail the payment.
export const DEMO_TOKEN = "tok_test_demo";

const DECLINED = "4000000000000002";
const NO_FUNDS = "4000000000009995";
const PENDING = "4000000000000259";

const digits = (value) => String(value ?? "").replace(/\D/g, "");

function brandOf(number) {
    if (number.startsWith("4")) return "visa";
    if (/^(5[1-5]|2[2-7])/.test(number)) return "mastercard";
    if (/^35/.test(number)) return "jcb";
    return "card";
}

// Returns { number, expiry, cvc, name } -> an object of messages (empty when all is fine).
export function validateCardFields({ number, expiry, cvc, name }, now = new Date()) {
    const errors = {};
    const pan = digits(number);
    if (pan.length < 13 || pan.length > 19) errors.number = "Enter the card number.";

    const [mm, yy] = String(expiry ?? "")
        .split("/")
        .map((part) => digits(part));
    const month = Number(mm);
    const year = 2000 + Number(yy);
    if (!mm || !yy || yy.length !== 2 || month < 1 || month > 12) {
        errors.expiry = "Enter the expiry as MM / YY.";
    } else if (
        year < now.getFullYear() ||
        (year === now.getFullYear() && month < now.getMonth() + 1)
    ) {
        errors.expiry = "This card has expired.";
    }

    if (!/^\d{3,4}$/.test(digits(cvc))) errors.cvc = "Enter the security code.";
    if (!String(name ?? "").trim()) errors.name = "Enter the name on the card.";
    return errors;
}

const randomPart = () =>
    (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2))
        .replaceAll("-", "")
        .slice(0, 12);

// Exchanges the card fields for a one-time token. Resolves { token, brand, last4 }.
export async function createCardToken(fields) {
    const errors = validateCardFields(fields);
    if (Object.keys(errors).length) throw Object.assign(new Error("Invalid card"), { errors });

    const number = digits(fields.number);
    const kind =
        number === DECLINED
            ? "declined_"
            : number === NO_FUNDS
              ? "nofunds_"
              : number === PENDING
                ? "pending_"
                : "";
    return {
        token: `tok_test_${kind}${randomPart()}`,
        brand: brandOf(number),
        last4: number.slice(-4),
    };
}
