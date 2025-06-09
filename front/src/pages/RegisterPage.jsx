import { useState } from 'react';
import API from '../service/api';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../service/authContext';

function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await API.post('/auth/register', form);
      login(res.data);
      navigate('/chat');
    } catch (err) {
      alert(err.response?.data?.message || 'Registration failed');
    }
  };

  return (
    <div className="d-flex justify-content-center align-items-center vh-100 bg-light">
      <form onSubmit={handleSubmit} className="bg-white p-4 rounded shadow-sm" style={{ width: '320px' }}>
        <h2 className="text-center mb-4">Register</h2>
        <div className="mb-3">
          <input type="text" className="form-control" placeholder="Username" required
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })} />
        </div>
        <div className="mb-3">
          <input type="email" className="form-control" placeholder="Email" required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="mb-3">
          <input type="password" className="form-control" placeholder="Password" required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </div>
        <button className="btn btn-primary w-100">Sign Up</button>
      </form>
    </div>
  );
}

export default RegisterPage;
