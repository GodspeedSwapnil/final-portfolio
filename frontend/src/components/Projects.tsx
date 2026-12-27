import { channelColor } from '../lib/graph'
import type { Resume } from '../lib/resume'

export function Projects({ projects }: Pick<Resume, 'projects'>) {
  return (
    <section aria-labelledby="projects">
      <h2 id="projects" className="section-heading">
        Projects
      </h2>
      <div className="mt-10 space-y-16">
        {projects.map((project, channel) => (
          <article
            key={project.id}
            className="grid gap-x-12 gap-y-5 border-t-2 pt-5 md:grid-cols-[1fr_1.4fr]"
            style={{ borderColor: channelColor(channel) }}
          >
            <div>
              <h3 className="text-2xl font-semibold">{project.name}</h3>
              {project.tagline && <p className="text-dim">{project.tagline}</p>}
            </div>
            <div className="max-w-prose">
              <p className="text-lg">{project.summary}</p>
              <ul className="mt-4 list-['–__'] space-y-1 pl-5 marker:text-dim">
                {project.highlights.map((highlight) => (
                  <li key={highlight}>{highlight}</li>
                ))}
              </ul>
              <p className="mt-4 text-dim">Built with {project.tech.join(', ')}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
