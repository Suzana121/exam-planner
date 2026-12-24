import { Link } from 'react-router';
import { ApiStatusLine } from '../components/ApiStatusLine';
import { CountdownSheet } from '../components/CountdownSheet';
import { Masthead } from '../components/Masthead';
import { todayText } from '../lib/format';

export function Landing() {
  return (
    <main className="guest">
      <Masthead>
        <Link to="/login" className="link">
          כניסה
        </Link>
      </Masthead>

      <section className="landing" aria-labelledby="hero-title">
        <div className="landing-copy">
          <h1 id="hero-title">כמה דקות ביום, וביום המבחן הכול יושב בראש.</h1>
          <p>
            מכניסים תאריך מבחן ואת החומר, ומקבלים כל יום סט קצר של כרטיסיות חזרה. התוכנית מסתדרת
            מחדש לבד אם מדלגים על יום, כך שכל החומר נחזר לפני המבחן.
          </p>
          <div className="actions">
            <Link to="/register" className="button button-today button-large">
              הרשמה
            </Link>
            <Link to="/login" className="button button-quiet button-large">
              כבר יש לי חשבון
            </Link>
          </div>
        </div>
        <CountdownSheet daysLeft={12} examTitle="מבחן בביולוגיה" today={todayText(14, 9)} />
      </section>

      <footer className="footer">
        <ApiStatusLine />
      </footer>
    </main>
  );
}
