import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout, { PasswordField, TextField } from '../components/AuthLayout';
import { useAuth } from '../service/authContext';

function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const { register } = useAuth();
  const navigate = useNavigate();
  const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

  const handleSubmit = async () => {
    await register(form);
    navigate('/chat');
  };

  return (
    <AuthLayout title="Create your account" action="Create account" busyAction="Creating your account…"
      onSubmit={handleSubmit} footer={<>Already have an account? <Link to="/login">Log in</Link></>}>
      <TextField id="username" label="Username" type="text" autoComplete="username" {...field('username')} />
      <TextField id="email" label="Email" type="email" autoComplete="email" {...field('email')} />
      <PasswordField autoComplete="new-password" minLength={8} {...field('password')}
        hint="At least 8 characters. It also locks your messages: if you lose it, nobody can recover them." />
    </AuthLayout>
  );
}

export default RegisterPage;
