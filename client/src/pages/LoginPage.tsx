import { Link } from "react-router-dom";

export const LoginPage = () => (
  <section>
    <h1>Log in</h1>
    <p>Sign in to your account.</p>
    <Link to="/register">Create an account</Link>
  </section>
);
