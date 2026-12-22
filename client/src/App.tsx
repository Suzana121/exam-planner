import { ApiStatusLine } from './components/ApiStatusLine';
import { CountdownSheet } from './components/CountdownSheet';

export default function App() {
  return (
    <main className="page">
      <header className="masthead">
        <h1 className="wordmark">מתכנן למבחן</h1>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h2 id="hero-title">כמה דקות ביום, וביום המבחן הכול יושב בראש.</h2>
          <p>
            מכניסים תאריך מבחן ואת החומר, ומקבלים כל יום סט קצר של כרטיסיות חזרה. התוכנית מסתדרת
            מחדש לבד אם מדלגים על יום, כך שכל החומר נחזר לפני המבחן.
          </p>
        </div>
        <CountdownSheet daysLeft={12} examTitle="מבחן בביולוגיה" cardsToday={14} minutesToday={9} />
      </section>

      <footer className="footer">
        <ApiStatusLine />
      </footer>
    </main>
  );
}
