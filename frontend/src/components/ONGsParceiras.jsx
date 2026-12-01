import React, { useContext } from 'react'
import { Link } from 'react-router-dom'
import { AdocaoContext } from '../context/AdocaoContext'
import AvatarOng from './AvatarOng'

const ONGsParceiras = () => {
  const { ongs } = useContext(AdocaoContext);
  const listaOngs = ongs || [];

  return (
    <section className='mt-10 bg-white border border-line rounded-2xl px-6 py-10'>

      <h2 className='font-display text-2xl sm:text-3xl font-bold text-sidebar text-center'>
        ONGs parceiras da Rede ADota
      </h2>

      <p className='text-sm text-muted text-center leading-relaxed max-w-2xl mx-auto mt-4'>
        Com a <span className='font-semibold text-ink'>Rede ADota</span>, organizações de proteção animal divulgam seus
        animais, campanhas e eventos em um só lugar. Conheça as instituições que já fazem parte da rede e ajudam a
        transformar histórias todos os dias.
      </p>

      <div className='flex flex-wrap items-start justify-center gap-8 sm:gap-12 mt-10'>
        {listaOngs.map((ong) => (
          <Link key={ong.id} to={`/ongs/${ong.id}`} className='group flex flex-col items-center gap-3 w-28'>
            <AvatarOng
              ong={ong}
              className='w-24 h-20 rounded-lg text-lg group-hover:opacity-90 transition-opacity'
            />

            <p className='text-xs text-muted group-hover:text-brand-600 text-center leading-snug transition-colors'>
              {ong.nome}
            </p>
          </Link>
        ))}

        {listaOngs.length === 0 && (
          <p className='text-sm text-muted text-center w-full'>
            Ainda não há ONGs registradas. Seja a primeira a juntar-se à rede!
          </p>
        )}
      </div>
    </section>
  )
}

export default ONGsParceiras