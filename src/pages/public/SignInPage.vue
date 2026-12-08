<script setup>
    import { computed, nextTick, onMounted, ref } from "vue";
    import { useRoute, useRouter } from "vue-router";
    import AuthAlt from "../../mods/auth/components/AuthAlt.vue";
    import EmailStep from "../../mods/auth/components/EmailStep.vue";
    import PasswordStep from "../../mods/auth/components/PasswordStep.vue";
    import RegisterStep from "../../mods/auth/components/RegisterStep.vue";
    import EventPhoto from "../../components/ui/EventPhoto.vue";
    import TicketSummary from "../../components/ui/TicketSummary.vue";
    import { useMocks } from "../../api.js";
    import { getPhoto } from "../../mocks/photos.js";
    import { useAuthStore } from "../../mods/auth/auth.store.js";
    import {
        mapServerErrors,
        validateEmail,
        validateFirstName,
        validateLastName,
        validatePassword,
    } from "../../mods/auth/lib/authForm.js";
    import { safeRedirect } from "../../mods/auth/lib/redirect.js";

    const route = useRoute();
    const router = useRouter();
    const auth = useAuthStore();

    // One page, three steps: "email", then "password" (known email) or "register" (new email).
    const step = ref("email");
    // Mock mode starts with the Figma sample address (it has no account, so it leads to Create account).
    const email = ref(useMocks ? "kenneth@example.com" : "");
    const password = ref("");
    const firstName = ref("");
    const lastName = ref("");
    const submitting = ref(false);
    const errors = ref({}); // { email, password, firstName, lastName }: text shown under each field
    const formError = ref(""); // network trouble, shown above the button
    const formArea = ref(null);

    const NETWORK_ERROR = "We could not reach Hollow Hall. Check your connection and try again.";

    // Where to go after sign-in. Never leaves this app, and never loops back to sign-in.
    const target = computed(() => {
        const path = safeRedirect(route.query.redirect);
        return router.resolve(path).name === "SignIn" ? "/" : path;
    });

    // If the user was on the way to checkout, show the ticket choice they picked.
    const booking = computed(() => {
        const resolved = router.resolve(target.value);
        if (resolved.name !== "Checkout") return null;
        return {
            eventId: String(resolved.params.id),
            tierId: String(resolved.query.tier ?? ""),
            qty: String(resolved.query.qty ?? "1"),
        };
    });

    // TODO(EBS-8): a real photo for this panel (a mock record stands in until then).
    const photo = getPhoto("crowd");

    const heading = computed(() => {
        if (step.value === "password") {
            return {
                label: booking.value ? "One step before checkout /" : "Welcome back /",
                title: "Sign in",
                copy: "Enter your password to sign in.",
            };
        }
        if (step.value === "register") {
            return {
                label: booking.value ? "One step before checkout /" : "New here /",
                title: "Create account",
                copy: "We found no account for this email. Add your name and a password to create one.",
            };
        }
        return booking.value
            ? {
                  label: "One step before checkout /",
                  title: "Sign in to book",
                  copy: "Your ticket choice is saved. Use your email to sign in or create an account; you come straight back here.",
              }
            : {
                  label: "Welcome /",
                  title: "Sign in or create an account",
                  copy: "",
              };
    });

    // Mock data only: tell testers what a new email does. No account details in it.
    const demoHint = useMocks ? "Demo: new email → create account" : "";

    // Move focus to the first field with an error, or the first field of the step.
    async function focusField() {
        await nextTick();
        const area = formArea.value;
        (area?.querySelector(".is-invalid") ?? area?.querySelector("input"))?.focus();
    }

    function setErrors(next) {
        errors.value = next;
        focusField();
    }

    function clearError(field) {
        if (errors.value[field]) errors.value = { ...errors.value, [field]: "" };
    }

    function goToStep(next) {
        step.value = next;
        errors.value = {};
        formError.value = "";
        focusField();
    }

    // A failed request is either a field problem the server explained, or a network problem.
    // `sent` is what the request carried, so the message can match what the user typed.
    function showFailure(e, sent) {
        const { form, ...fields } = mapServerErrors(e, sent);
        if (form) {
            // Too many requests: the server's own message, above the button.
            formError.value = form;
        } else if (Object.keys(fields).length) {
            // An email problem belongs to step one.
            if (fields.email && step.value !== "email") step.value = "email";
            setErrors(fields);
        } else {
            formError.value = NETWORK_ERROR;
        }
    }

    async function run(work) {
        if (submitting.value) return;
        formError.value = "";
        submitting.value = true;
        try {
            await work();
        } finally {
            submitting.value = false;
        }
    }

    function submitEmail() {
        const problem = validateEmail(email.value);
        if (problem) return setErrors({ email: problem });
        email.value = email.value.trim();
        return run(async () => {
            let exists;
            try {
                exists = await auth.lookupEmail(email.value);
            } catch (e) {
                return showFailure(e, { email: email.value });
            }
            password.value = "";
            goToStep(exists ? "password" : "register");
        });
    }

    function submitPassword() {
        const problem = validatePassword(password.value);
        if (problem) return setErrors({ password: problem });
        return run(async () => {
            try {
                await auth.signIn({ email: email.value, password: password.value });
            } catch (e) {
                if (e.response?.status === 401) {
                    password.value = "";
                    return setErrors({ password: "Wrong password. Check it and try again." });
                }
                return showFailure(e, { email: email.value });
            }
            await router.replace(target.value);
        });
    }

    function submitRegister() {
        const next = {};
        const firstNameProblem = validateFirstName(firstName.value);
        const lastNameProblem = validateLastName(lastName.value);
        const passwordProblem = validatePassword(password.value, { isNew: true });
        if (firstNameProblem) next.firstName = firstNameProblem;
        if (lastNameProblem) next.lastName = lastNameProblem;
        if (passwordProblem) next.password = passwordProblem;
        if (Object.keys(next).length) return setErrors(next);
        const sent = {
            firstName: firstName.value.trim(),
            lastName: lastName.value.trim(),
            email: email.value,
            password: password.value,
        };
        return run(async () => {
            try {
                await auth.register(sent);
            } catch (e) {
                return showFailure(e, sent);
            }
            await router.replace(target.value);
        });
    }

    // "Change email": back to step one with the email still filled in.
    function changeEmail() {
        password.value = "";
        goToStep("email");
    }

    onMounted(focusField);
</script>

<template>
    <section class="signin">
        <div ref="formArea" class="signin-main">
            <div class="signin-head">
                <div class="label">{{ heading.label }}</div>
                <h1 class="display page-title signin-title">{{ heading.title }}</h1>
                <p v-if="heading.copy" class="signin-copy">{{ heading.copy }}</p>
            </div>

            <EmailStep
                v-if="step === 'email'"
                v-model="email"
                :error="errors.email"
                :form-error="formError"
                :submitting="submitting"
                @edit="clearError('email')"
                @submit="submitEmail"
            />
            <PasswordStep
                v-else-if="step === 'password'"
                v-model="password"
                :email="email"
                :error="errors.password"
                :form-error="formError"
                :submitting="submitting"
                @edit="clearError('password')"
                @change-email="changeEmail"
                @submit="submitPassword"
            />
            <RegisterStep
                v-else
                v-model:first-name="firstName"
                v-model:last-name="lastName"
                v-model:password="password"
                :email="email"
                :errors="errors"
                :form-error="formError"
                :submitting="submitting"
                @edit="clearError"
                @change-email="changeEmail"
                @submit="submitRegister"
            />
            <AuthAlt :demo="step === 'email' ? demoHint : ''" />
        </div>

        <TicketSummary
            v-if="booking"
            class="signin-summary"
            :event-id="booking.eventId"
            :tier-id="booking.tierId"
            :qty="booking.qty"
        />
        <EventPhoto
            v-else-if="photo"
            class="signin-photo"
            :src="photo.src"
            alt=""
            place="card"
            :credit="photo.credit"
            credit-position="top"
            credit-align="left"
            credit-inset
            hide-edited
            ratio="560 / 820"
        >
            <p class="display signin-photo-text" aria-hidden="true">
                See you<br />at the<br />front
            </p>
        </EventPhoto>
    </section>
</template>
