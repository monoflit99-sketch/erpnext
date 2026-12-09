import './style.css';

export const metadata = {
  title: 'Hoor Fashion Wholesale | Clothing for Women & Men',
  description: 'Shop wholesale and individual clothing prices, choose your variants, and order with cash on delivery or WhatsApp.',
};

export default function Layout({ children }) {
  return <html lang="en"><body>
    <nav className="global-nav" aria-label="ClothERP workspace">
      <strong>ClothERP</strong>
      <a href="/inventory">Inventory / Login</a>
      <a href="/company">Company</a>
      <a href="/operations">POS &amp; Operations</a>
      <a href="/finance">Finance</a>
      <a href="/trade">Store admin</a>
      <a href="/shop">Storefront</a>
    </nav>
    {children}
  </body></html>;
}
