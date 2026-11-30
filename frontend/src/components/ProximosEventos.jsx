import React, { useContext } from 'react'
import { Link } from 'react-router-dom'
import { FaArrowRight, FaCalendarDays } from 'react-icons/fa6'
import { AdocaoContext } from '../context/AdocaoContext'
import EventoCard from './EventoCard'

const ProximosEventos = () => {
  const { eventos } = useContext(AdocaoContext);

  if (!eventos || eventos.length === 0) {
    return (
      <section className='mt-10'>
        <div className='flex items-start justify-between gap-4 mb-5'>
          <div>
            <h2 className='font-display text-xl font-bold text-forest-800'>Próximos Eventos</h2>
            <p className='text-sm text-muted mt-1'>Feiras de adoção, mutirões de castração e campanhas solidárias.</p>
          </div>
          <Link to='/eventos' className='flex items-center gap-2 bg-brand-500 hover:bg-brand-600 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors whitespace-nowrap'>
            Ver eventos <FaArrowRight className='text-xs' />
          </Link>
        </div>

        <div className='bg-white border border-line rounded-xl p-6 flex items-center gap-4 text-sm text-muted'>
          <div className='w-10 h-10 rounded-lg bg-brand-50 text-brand-500 flex items-center justify-center shrink-0'>
            <FaCalendarDays />
          </div>
          <p>Nenhum evento cadastrado no momento. Acompanhe a agenda das ONGs na aba de eventos.</p>
        </div>
      </section>
    )
  }

  return (
    <section className='mt-10'>
      <div className='flex items-start justify-between gap-4 mb-5'>
        <div>
          <h2 className='font-display text-xl font-bold text-forest-800'>Próximos Eventos</h2>
          <p className='text-sm text-muted mt-1'>Feiras de adoção, mutirões de castração e campanhas solidárias.</p>
        </div>

        <Link to='/eventos' className='flex items-center gap-2 bg-brand-500 hover:bg-brand-600 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors whitespace-nowrap'>
          Ver todos <FaArrowRight className='text-xs' />
        </Link>
      </div>

      <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'>
        {eventos.slice(0, 3).map((evento) => (
          <EventoCard key={evento.id} evento={evento} />
        ))}
      </div>
    </section>
  )
}

export default ProximosEventos
