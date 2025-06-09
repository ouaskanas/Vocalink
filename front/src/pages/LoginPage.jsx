import { useState } from 'react';
import API from '../service/api';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../service/authContext';

function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' });
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await API.post('/auth/login', form);
      login(res.data);
      navigate('/chat');
    } catch (err) {
      alert(err.response?.data?.message || 'Login failed');
    }
  };

  return (
    <div className="d-flex justify-content-center align-items-center vh-100 bg-light">
      <form onSubmit={handleSubmit} className="bg-white p-4 rounded shadow-sm" style={{ width: '320px' }}>
        <h2 className="text-center mb-4">Login</h2>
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
        <button className="btn btn-success w-100">Log In</button>
      </form>
    </div>
  );
}

export default LoginPage;
