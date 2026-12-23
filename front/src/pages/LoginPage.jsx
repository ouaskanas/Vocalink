import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout, { PasswordField, TextField } from '../components/AuthLayout';
import { useAuth } from '../service/authContext';

function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' });
  const { login } = useAuth();
  const navigate = useNavigate();
  const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

  const handleSubmit = async () => {
    await login(form);
    navigate('/chat');
  };

  return (
    <AuthLayout title="Welcome back" action="Log in" busyAction="Logging in…" onSubmit={handleSubmit}
      footer={<>New to Vocalink? <Link to="/register">Create an account</Link></>}>
      <TextField id="email" label="Email" type="email" autoComplete="email" {...field('email')} />
      <PasswordField autoComplete="current-password" {...field('password')} />
    </AuthLayout>
  );
}

export default LoginPage;
