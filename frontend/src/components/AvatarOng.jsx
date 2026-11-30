import React, { useState } from 'react'
import { gerarSigla, obterCor } from '../utils/ong'

/**
 * Exibe a foto de perfil da ONG quando cadastrada ou, como fallback,
 * a sigla com a cor institucional gerada a partir do ID.
 */
const AvatarOng = ({ ong, className = 'w-12 h-12 rounded-xl text-base' }) => {
  const [urlComErro, setUrlComErro] = useState(null);
  const mostrarFoto = Boolean(ong?.foto_perfil) && urlComErro !== ong.foto_perfil;

  if (mostrarFoto) {
    return (
      <img
        src={ong.foto_perfil}
        alt={ong.nome || 'Foto da ONG'}
        onError={() => setUrlComErro(ong.foto_perfil)}
        className={`${className} object-cover shrink-0 bg-surface`}
      />
    )
  }

  return (
    <div className={`${className} ${obterCor(ong?.id)} text-white font-display font-bold flex items-center justify-center shrink-0`}>
      {gerarSigla(ong?.nome)}
    </div>
  )
}

export default AvatarOng
