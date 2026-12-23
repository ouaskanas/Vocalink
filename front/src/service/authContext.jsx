import { createContext, useContext, useState } from "react";
import API from "./api";
import { createIdentity, deriveKeys, openIdentity } from "./crypto";

const AuthContext = createContext();

const loadSession = () => {
  const session = JSON.parse(localStorage.getItem("user"));
  // Sessions from before encryption have no key: log in again.
  return session?.identity ? session : null;
};

// Lets the page show its busy state before the key derivation blocks it.
const nextPaint = () => new Promise((resolve) => setTimeout(resolve, 50));

export const AuthProvider = ({ children }) => {
  // { user, token, identity: { publicKey, privateKey } }
  const [user, setUser] = useState(loadSession);

  const save = (session) => {
    localStorage.setItem("user", JSON.stringify(session));
    setUser(session);
  };

  const register = async ({ username, email, password }) => {
    await nextPaint();
    const { authKey, wrapKey } = deriveKeys(email, password);
    const { publicKey, privateKey, encryptedPrivateKey } = createIdentity(wrapKey);
    const { data } = await API.post("/auth/register", { username, email, authKey, publicKey, encryptedPrivateKey });
    save({ user: data.user, token: data.token, identity: { publicKey, privateKey } });
  };

  const login = async ({ email, password }) => {
    await nextPaint();
    const { authKey, wrapKey } = deriveKeys(email, password);
    const { data } = await API.post("/auth/login", { email, authKey });
    save({ user: data.user, token: data.token, identity: openIdentity(data.encryptedPrivateKey, wrapKey) });
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem("user");
  };

  return (
    <AuthContext.Provider value={{ user, register, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
export const useAuth = () => useContext(AuthContext);
