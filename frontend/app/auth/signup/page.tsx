import { redirect } from "next/navigation";

/** The login page holds the sign-up form. */
export default function SignupPage() {
    redirect('/auth/login?form=signup');
}
