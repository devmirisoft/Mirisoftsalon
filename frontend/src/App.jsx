import Router from "./route/Index";
import { AuthProvider } from "./auth/AuthContext";
import { Slide, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

const App = () => {
  return (
    <AuthProvider>
      <Router />
      <ToastContainer position="top-right" autoClose={2000} transition={Slide} />
    </AuthProvider>
  );
};
export default App;
