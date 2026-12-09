import './style.css';

export const metadata = {
  title: 'Hoor Fashion Wholesale | Clothing for Women & Men',
  description: 'Shop wholesale and individual clothing prices, choose your variants, and order with cash on delivery or WhatsApp.',
};

export default function Layout({ children }) {
  return <html lang="en"><body>
    {children}
  </body></html>;
}
