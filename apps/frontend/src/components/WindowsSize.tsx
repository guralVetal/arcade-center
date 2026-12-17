import { startTransition, useEffect, useState } from "react";
import { useAppSelector } from "../store/hooks.js";

const WindowsSize = () => {
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const theme = useAppSelector((state) => state.theme.theme);
  const isAuth = useAppSelector((state) => state.profile.isAuth);

  useEffect(() => {
    const listener = () => {
      startTransition(() => {
        setWidth(window.innerWidth);
        setHeight(window.innerHeight);
      });
    };
    listener();
    window.addEventListener("resize", listener);
    return () => {
      window.removeEventListener("resize", listener);
    };
  }, []);

  if (!isAuth) {
    return <></>;
  }

  return (
    <div className={theme === "dark" ? "footer-dark" : "footer-light"}>
      <footer className="Windows-width">
        <p>{`© 2025 Мій Проєкт. Усі права захищено. [Windows width: ${width} height: ${height}].`}</p>
      </footer>
    </div>
  );
};

export default WindowsSize;
