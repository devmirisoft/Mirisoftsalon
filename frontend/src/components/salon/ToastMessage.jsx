import { useEffect } from "react";
import { toast } from "react-toastify";

// Drop-in for a page-level Alert banner. `clear` is the state setter: it resets
// the message once shown, so the same message can pop up again next time.
const ToastMessage = ({ message, clear, type = "error" }) => {
  useEffect(() => {
    if (!message) return;
    toast[type](message, { toastId: message });
    clear("");
  }, [message, clear, type]);
  return null;
};

export default ToastMessage;
