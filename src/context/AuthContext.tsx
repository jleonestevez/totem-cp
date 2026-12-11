import React, { createContext, useContext, useState, useEffect } from "react";

export type UserProfile = {
  name: string;
  avatar: string | null;
};

type AuthContextType = {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isBlocked: boolean;
  savedEmail: string;
  login: (email: string, password: string) => Promise<{ success: boolean; message: string }>;
  logout: () => void;
  reauthenticate: (password: string) => Promise<{ success: boolean; message: string }>;
  trigger401: () => void;
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const logMessage = (msg: string) => {
  console.log(msg);
  const api = (window as any).electronAPI;
  if (api?.logger?.log) {
    api.logger.log(msg);
  }
};

const logError = (msg: string) => {
  console.error(msg);
  const api = (window as any).electronAPI;
  if (api?.logger?.error) {
    api.logger.error(msg);
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isBlocked, setIsBlocked] = useState<boolean>(false);
  const [savedEmail, setSavedEmail] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);

  // Cargar estado inicial desde localStorage
  useEffect(() => {
    try {
      const storedToken = localStorage.getItem("auth_token");
      const storedUser = localStorage.getItem("auth_user");
      const storedEmail = localStorage.getItem("auth_email");
      const storedBlocked = localStorage.getItem("auth_is_blocked");

      if (storedToken && storedUser) {
        setToken(storedToken);
        setUser(JSON.parse(storedUser));
      }
      if (storedEmail) {
        setSavedEmail(storedEmail);
      }
      if (storedBlocked === "true") {
        setIsBlocked(true);
      }
    } catch (e) {
      console.error("Error loading auth data from localStorage:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  const login = async (email: string, password: string): Promise<{ success: boolean; message: string }> => {
    logMessage(`[Login Attempt] Iniciando intento de inicio de sesión para: ${email}`);
    try {
      const baseUrl = import.meta.env.VITE_API_URL || "https://www.siga-cps.cl";
      const url = `${baseUrl.replace(/\/$/, "")}/api/auth/login`;

      let result;
      const api = (window as any).electronAPI;
      if (api?.auth?.login) {
        logMessage(`[Login Attempt] Usando canal IPC nativo de Electron para llamar: ${url}`);
        result = await api.auth.login({ email, password, url, totem_especial: true });
      } else {
        logMessage(`[Login Attempt] Usando fetch directo en navegador para llamar: ${url}`);
        try {
          const response = await fetch(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ email, password, totem_especial: true }),
          });
          const status = response.status;
          const text = await response.text();
          result = { success: true, status, text };
        } catch (e: any) {
          result = { success: false, error: e.message || e };
        }
      }

      if (!result.success) {
        logError(`[Login Error] Error en la conexión física: ${result.error}`);
        return { success: false, message: "Error de conexión con el servidor. Inténtalo de nuevo." };
      }

      logMessage(`[Login Attempt] Respuesta de autenticación recibida con HTTP ${result.status}`);
      logMessage(`[Login Attempt] Cuerpo de la respuesta (Raw): ${result.text}`);

      let data;
      try {
        data = JSON.parse(result.text);
      } catch (e) {
        logError(`[Login Attempt] Error al parsear JSON de respuesta: ${result.text}`);
        return { success: false, message: "Respuesta inválida del servidor." };
      }

      if (result.status === 200 && data.status && data.token) {
        const profile: UserProfile = {
          name: data.user?.name || "Usuario",
          avatar: data.user?.avatar || null,
        };

        setToken(data.token);
        setUser(profile);
        setSavedEmail(email);
        setIsBlocked(false);

        localStorage.setItem("auth_token", data.token);
        localStorage.setItem("auth_user", JSON.stringify(profile));
        localStorage.setItem("auth_email", email);
        localStorage.removeItem("auth_is_blocked");

        logMessage(`[Login Success] Usuario autenticado exitosamente: ${profile.name}`);
        return { success: true, message: data.message || "Usuario autenticado correctamente" };
      } else {
        logError(`[Login Failure] Credenciales rechazadas o error de API: ${JSON.stringify(data)}`);
        return { success: false, message: data.message || "Credenciales incorrectas" };
      }
    } catch (error: any) {
      logError(`[Login Error] Excepción no controlada: ${error?.message || error}`);
      return { success: false, message: "Error de conexión con el servidor. Inténtalo de nuevo." };
    }
  };

  const reauthenticate = async (password: string): Promise<{ success: boolean; message: string }> => {
    if (!savedEmail) {
      logError("[Reauth Error] No hay correo guardado para re-autenticar.");
      return { success: false, message: "No hay un correo guardado para re-autenticar." };
    }
    logMessage(`[Reauth Attempt] Intentando re-autenticación para: ${savedEmail}`);
    const result = await login(savedEmail, password);
    if (result.success) {
      setIsBlocked(false);
      localStorage.removeItem("auth_is_blocked");
      logMessage("[Reauth Success] Re-autenticación exitosa. App desbloqueada.");
    } else {
      logError(`[Reauth Failure] Re-autenticación fallida: ${result.message}`);
    }
    return result;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    setIsBlocked(false);
    localStorage.removeItem("auth_token");
    localStorage.removeItem("auth_user");
    localStorage.removeItem("auth_is_blocked");
    // Mantenemos el savedEmail para facilitar el próximo login
  };

  const trigger401 = () => {
    setIsBlocked(true);
    localStorage.setItem("auth_is_blocked", "true");
  };

  // Wrapper para llamadas API que detecta 401
  const apiFetch = async (url: string, options: RequestInit = {}): Promise<Response> => {
    logMessage(`[API Request] Iniciando llamada a ${url}`);
    
    // Construir cabeceras planas
    const headersObj: Record<string, string> = {};
    if (options.headers) {
      const h = new Headers(options.headers);
      h.forEach((value, key) => {
        headersObj[key] = value;
      });
    }
    if (token) {
      headersObj["Authorization"] = `Bearer ${token}`;
    }

    let result;
    const api = (window as any).electronAPI;
    if (api?.api?.request) {
      logMessage(`[API Request] Usando canal IPC nativo de Electron para llamar: ${url}`);
      result = await api.api.request({
        url,
        method: options.method || "GET",
        headers: headersObj,
        body: options.body || undefined
      });
    } else {
      logMessage(`[API Request] Usando fetch directo en navegador para llamar: ${url}`);
      // Fallback para navegador
      try {
        const response = await fetch(url, {
          ...options,
          headers: headersObj,
        });
        const status = response.status;
        const text = await response.text();
        result = { success: true, status, text };
      } catch (err: any) {
        result = { success: false, error: err.message || err };
      }
    }

    if (!result.success) {
      logError(`[API Request Error] Error de conexión física: ${result.error}`);
      throw new Error(result.error);
    }

    logMessage(`[API Response] ${url} retornó código: ${result.status}`);
    
    if (result.status === 401) {
      logError(`[API 401 Blocked] Recibido 401 de ${url}. Forzando bloqueo de pantalla.`);
      trigger401();
    }

    // Retornar un mock compatible con el objeto Response estándar
    return {
      status: result.status,
      ok: result.status >= 200 && result.status < 300,
      json: async () => JSON.parse(result.text),
      text: async () => result.text,
    } as Response;
  };

  if (loading) {
    return null; // O un spinner de carga del sistema
  }

  const isAuthenticated = !!token;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated,
        isBlocked,
        savedEmail,
        login,
        logout,
        reauthenticate,
        trigger401,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
