import "./css/NotFound.css";
import confusedSvg from "../assets/confused.svg";
import FadeIn from "../components/FadeIn";

export default function NotFound() {
  return (
    <div className="notfound-root">
        <FadeIn>
            <h2>Invalid Link</h2>
            <p>This page requires a valid quiz ID.</p>

            <img
                src={confusedSvg}
                alt="Confused person illustration"
                className="notfound-img"
            />
        </FadeIn>
    </div>
  );
}
