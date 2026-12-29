import { redirect } from "next/navigation";

/** The login page holds the forgotten-password form. */
export default function ForgotPasswordPage() {
    redirect('/auth/login?form=forgot');
}
